"""Create a printable portfolio from the published project snapshot and real CAD files."""
import json
import re
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "pages-content/portfolio.json").read_text(encoding="utf-8"))
FILES = ROOT / "pages-content/files"
TEMP = ROOT / "tmp/pdfs"
TEMP.mkdir(parents=True, exist_ok=True)
OUT = ROOT / "public/portfolio.pdf"
OUT.parent.mkdir(exist_ok=True)
FONT_DIRS = [Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu")]
for family, candidates in {
    "Regular": ["arial.ttf", "DejaVuSans.ttf"],
    "Bold": ["arialbd.ttf", "DejaVuSans-Bold.ttf"],
}.items():
    font = next((d / f for d in FONT_DIRS for f in candidates if (d / f).exists()), None)
    if not font:
        raise RuntimeError("Не найден шрифт с поддержкой кириллицы")
    pdfmetrics.registerFont(TTFont(family, str(font)))

def file_for(url):
    return FILES / url.rsplit("/", 1)[-1]

def triangles(path):
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 80)[0] if len(data) >= 84 else 0
    if count and len(data) == 84 + 50 * count:
        dtype = np.dtype([("normal", "<f4", (3,)), ("vertices", "<f4", (3, 3)), ("attr", "<u2")])
        return np.frombuffer(data, dtype=dtype, count=count, offset=84)["vertices"].astype(float)
    values = re.findall(rb"vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)", data)
    return np.array(values, dtype=float).reshape((-1, 3, 3))

def render_model(project):
    path = TEMP / (project["id"] + ".png")
    if path.exists():
        return Image.open(path).convert("RGB")
    faces = triangles(file_for(project["modelUrl"]))
    if not len(faces) or not np.isfinite(faces).all():
        raise ValueError("Некорректная STL-модель")
    faces -= (faces.min(axis=(0, 1)) + faces.max(axis=(0, 1))) / 2
    view = np.array([1.3, -1.7, 1.15])
    view /= np.linalg.norm(view)
    right = np.cross([0, 0, 1], view)
    right /= np.linalg.norm(right)
    up = np.cross(view, right)
    projected = faces @ np.stack([right, up, view], axis=1)
    lo, hi = projected.min(axis=(0, 1)), projected.max(axis=(0, 1))
    scale = min(820 / max(hi[0] - lo[0], 1e-9), 560 / max(hi[1] - lo[1], 1e-9))
    xy = projected[:, :, :2].copy()
    xy -= (lo[:2] + hi[:2]) / 2
    xy *= scale
    xy[:, :, 0] += 450
    xy[:, :, 1] = 320 - xy[:, :, 1]
    normals = np.cross(projected[:, 1] - projected[:, 0], projected[:, 2] - projected[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    normals /= np.maximum(lengths[:, None], 1e-12)
    normals[normals[:, 2] < 0] *= -1
    light = np.array([-0.45, 0.65, 0.85])
    light /= np.linalg.norm(light)
    brightness = np.clip(0.35 + 0.65 * (normals @ light), 0.24, 1)
    spec = np.maximum(0, normals[:, 2]) ** 12 * 20
    rgb = np.clip(np.array([153, 177, 201])[None, :] * brightness[:, None] + spec[:, None], 0, 255).astype(int)
    image = Image.new("RGB", (900, 640), (239, 243, 248))
    draw = ImageDraw.Draw(image)
    for i in np.argsort(projected[:, :, 2].mean(axis=1)):
        if lengths[i] < 1e-12:
            continue
        draw.polygon([tuple(p) for p in xy[i]], fill=tuple(rgb[i]))
    image.save(path)
    return image

def image_for(project):
    if project.get("modelUrl"):
        return render_model(project)
    image = Image.open(file_for(project["images"][0])).convert("RGB")
    w, h = image.size
    return image.crop((int(w * .12), int(h * .10), int(w * .88), int(h * .90)))

W, H = A4
INK = colors.HexColor("#172334")
MUTED = colors.HexColor("#4c6075")
BLUE = colors.HexColor("#1766ba")
PALE = colors.HexColor("#eff3f8")
DARK = colors.HexColor("#111b29")
WHITE = colors.white
SITE = "https://wupiupi.github.io/mechanical-design-portfolio/"
c = canvas.Canvas(str(OUT), pagesize=A4, pageCompression=1)
c.setTitle("Павел Макей | Инженерное портфолио")
c.setAuthor(DATA["profile"]["name"])
projects = DATA["projects"]
def find(prefix):
    return next(p for p in projects if p["title"].startswith(prefix))
def txt(x, y, value, size=11, font="Regular", color=INK):
    c.setFillColor(color)
    c.setFont(font, size)
    c.drawString(x, y, value)
def wrap(value, font, size, width):
    result = []
    for para in value.split("\n"):
        line = ""
        for word in para.split():
            trial = (line + " " + word).strip()
            if line and pdfmetrics.stringWidth(trial, font, size) > width:
                result.append(line)
                line = word
            else:
                line = trial
        result.append(line)
    return result
def para(x, y, value, width, size=11, leading=16, color=MUTED, font="Regular"):
    for line in wrap(value, font, size, width):
        txt(x, y, line, size, font, color)
        y -= leading
    return y
def image_box(project, x, y, w, h):
    c.setFillColor(PALE)
    c.roundRect(x, y, w, h, 9, fill=1, stroke=0)
    image = image_for(project)
    iw, ih = image.size
    factor = min((w - 12) / iw, (h - 12) / ih)
    dw, dh = iw * factor, ih * factor
    c.drawImage(ImageReader(image), x + (w - dw) / 2, y + (h - dh) / 2, dw, dh, mask="auto")
def link_project(project, x, y, w):
    c.linkURL(SITE + "projects/" + project["id"] + "/", (x, y, x + w, y + 18), relative=0)
def footer(n):
    c.setStrokeColor(colors.HexColor("#d6dfe8"))
    c.line(40, 40, W - 40, 40)
    txt(40, 23, "ПАВЕЛ МАКЕЙ  /  ИНЖЕНЕРНОЕ ПОРТФОЛИО", 8, "Bold", MUTED)
    txt(W - 62, 23, f"{n:02d}", 9, "Bold", BLUE)
def header(kicker, title, n):
    txt(40, H - 48, kicker, 9, "Bold", BLUE)
    txt(40, H - 84, title, 23, "Bold")
    footer(n)

# Cover
c.setFillColor(DARK)
c.rect(0, 0, W, H, fill=1, stroke=0)
txt(42, H - 62, "ИНЖЕНЕРНОЕ ПОРТФОЛИО", 11, "Bold", colors.HexColor("#76b8ff"))
txt(42, H - 120, DATA["profile"]["name"], 36, "Bold", WHITE)
txt(42, H - 152, "Инженер-конструктор", 19, "Regular", WHITE)
txt(42, H - 178, "3D-моделирование в SolidWorks", 13, "Regular", colors.HexColor("#b7c8dc"))
image_box(find("Роботизированный манипулятор"), 40, 245, W - 80, 330)
txt(42, 213, "Роботизированный манипулятор", 13, "Bold", WHITE)
txt(42, 188, "Сборка SolidWorks", 10, "Regular", colors.HexColor("#b7c8dc"))
txt(42, 72, "Интерактивная галерея проектов", 11, "Bold", colors.HexColor("#76b8ff"))
c.linkURL(SITE, (40, 60, W - 40, 90))
c.showPage()

# Profile
header("01 / ПРОФИЛЬ", "Обо мне и компетенции", 2)
y = para(40, H - 128, DATA["profile"]["about"], W - 80, 11, 17)
txt(40, y - 25, "Технические навыки", 17, "Bold")
y -= 57
skills = ["SolidWorks", "3D-моделирование", "Параметрическое моделирование",
          "Проектирование механических деталей", "Создание сборочных единиц",
          "Работа с сопряжениями", "Создание технических чертежей",
          "Допуски и посадки", "Основы ЕСКД и ГОСТ", "Основы материаловедения"]
for i, skill in enumerate(skills):
    x = 40 + (i % 2) * 260
    yy = y - (i // 2) * 38
    c.setFillColor(PALE)
    c.roundRect(x, yy - 10, 250, 30, 5, fill=1, stroke=0)
    txt(x + 9, yy, skill, 9, "Bold")
c.showPage()

def assembly_page(n, kicker, assembly, components):
    header(kicker, assembly["title"], n)
    image_box(assembly, 40, 375, W - 80, 340)
    txt(40, 349, "Сборка SolidWorks", 12, "Bold")
    txt(40, 320, "Отдельные детали", 14, "Bold")
    for i, p in enumerate(components):
        x = 40 + i * 263
        image_box(p, x, 114, 250, 180)
        para(x, 96, p["title"].split(" · ")[-1], 245, 9, 12, INK, "Bold")
    link_project(assembly, 40, 330, 200)
    c.showPage()

assembly_page(3, "02 / МЕХАНИЗМЫ", find("Роботизированный манипулятор"),
              [find("Роботизированный манипулятор · Левый рычаг"), find("Роботизированный манипулятор · Зубчатая деталь привода")])
assembly_page(4, "03 / МЕХАНИЗМЫ", find("Дифференциал редуктора"),
              [find("Дифференциал редуктора · G 40"), find("Дифференциал редуктора · G 60")])

header("04 / ПРОЕКТЫ", "Изделия и механизмы", 5)
lamp = find("Настольная лампа")
kalmar = find("Полка для компакт-диска Kalmar · Механизм")
image_box(lamp, 40, 380, 250, 300)
image_box(kalmar, 305, 380, 250, 300)
txt(40, 356, lamp["title"], 13, "Bold")
para(40, 335, "Сборка SolidWorks", 240, 10)
para(305, 356, "Механизм подачи диска", 245, 12, 15, INK, "Bold")
para(305, 335, "Полка для компакт-диска Kalmar", 245, 10)
link_project(lamp, 40, 340, 245)
link_project(kalmar, 305, 315, 245)
txt(40, 260, "Моделирование в SolidWorks", 16, "Bold")
para(40, 233, "В портфолио представлены сборки и отдельные детали. На сайте STL-модели можно вращать и изучать с разных ракурсов.", W - 80, 11, 17)
c.showPage()

header("05 / CAD-ГАЛЕРЕЯ", "Подборка деталей", 6)
selection = [find("Роботизированный манипулятор · Корпус"), find("Дифференциал редуктора · G 20.1"),
             find("Полка для компакт-диска Kalmar · Кнопка"), find("Учебная деталь 01")]
for i, p in enumerate(selection):
    x, y = 40 + (i % 2) * 263, 493 - (i // 2) * 214
    image_box(p, x, y, 250, 165)
    para(x, y - 17, p["title"].split(" · ")[-1], 245, 10, 13, INK, "Bold")
    link_project(p, x, y - 30, 245)
txt(40, 190, "Контакты", 16, "Bold")
profile = DATA["profile"]
txt(40, 165, profile["email"], 11, "Regular", BLUE)
c.linkURL("mailto:" + profile["email"], (40, 158, 300, 180))
txt(40, 142, "LinkedIn", 11, "Regular", BLUE)
c.linkURL(profile["linkedin"], (40, 135, 120, 155))
txt(40, 118, "Открыть полное портфолио на сайте", 11, "Bold", BLUE)
c.linkURL(SITE, (40, 110, 340, 130))
c.showPage()
c.save()
print(OUT)
