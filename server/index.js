import express from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { readFile, unlink } from 'node:fs/promises'
import { extname, resolve, basename } from 'node:path'
import { db, filesDir, getSetting, setSetting, getProject, saveProject, listProjects } from './store.js'
import { newToken, tokenHash, verifyPassword } from './security.js'

const app = express()
const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 3000)
const origin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : ''
const secure = origin.startsWith('https://')
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  if (!dev) res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const expected = origin || `${req.protocol}://${req.get('host')}`
    if (req.get('X-Portfolio-Request') !== '1' || (req.get('origin') && req.get('origin') !== expected)) {
      return res.status(403).json({ error: 'Источник запроса не разрешён.' })
    }
  }
  next()
})
app.use(express.json({ limit: '128kb' }))
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next() })

function session(req) {
  const token = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('portfolio_session='))?.slice(18)
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  const hash = tokenHash(token)
  return db.prepare('SELECT token FROM sessions WHERE token = ? AND expires > ?').get(hash, Date.now()) ? hash : null
}
function auth(req, res, next) {
  if (!session(req)) return res.status(401).json({ error: 'Войдите в систему, чтобы продолжить.' })
  next()
}
const cookie = (token, maxAge) => `portfolio_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
const attempts = new Map()
app.post('/api/login', (req, res) => {
  const key = req.ip
  const now = Date.now()
  const record = attempts.get(key)
  if (record && record.until > now && record.count >= 8) return res.status(429).json({ error: 'Слишком много попыток. Повторите через 15 минут.' })
  const password = req.body?.password
  const stored = getSetting('adminPassword')
  if (!stored) return res.status(503).json({ error: 'Сначала настройте пароль администратора на сервере.' })
  if (!verifyPassword(password, stored)) {
    const current = record && record.until > now ? record : { count: 0, until: now + 900000 }
    current.count++
    if (attempts.size > 10000) attempts.clear()
    attempts.set(key, current)
    return res.status(401).json({ error: 'Неверный пароль.' })
  }
  attempts.delete(key)
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(now)
  const token = newToken()
  db.prepare('INSERT INTO sessions (token, expires) VALUES (?,?)').run(tokenHash(token), now + 8 * 3600000)
  res.setHeader('Set-Cookie', cookie(token, 28800))
  res.json({ ok: true })
})
app.get('/api/session', (req, res) => res.json({ authenticated: !!session(req) }))
app.post('/api/logout', (req, res) => {
  const token = session(req)
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
  res.setHeader('Set-Cookie', cookie('', 0))
  res.json({ ok: true })
})
app.get('/api/portfolio', (req, res) => {
  res.json({ profile: JSON.parse(getSetting('profile')), projects: listProjects().filter(p => p.published) })
})
app.get('/api/admin/projects', auth, (req, res) => res.json(listProjects()))

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, filesDir),
    filename: (req, file, cb) => cb(null, randomUUID() + '.tmp'),
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 9, fields: 4, fieldSize: 128 * 1024 },
}).fields([{ name: 'model', maxCount: 1 }, { name: 'images', maxCount: 6 }, { name: 'drawing', maxCount: 1 }, { name: 'cv', maxCount: 1 }])

async function acceptFile(file, kind) {
  const size = file.size
  const head = await new Promise((resolveHead, reject) => {
    const chunks = []
    const stream = createReadStream(file.path, { start: 0, end: Math.min(size - 1, 4095) })
    stream.on('data', chunk => chunks.push(chunk))
    stream.on('end', () => resolveHead(Buffer.concat(chunks)))
    stream.on('error', reject)
  })
  let ext = ''
  if (kind === 'model') {
    const binary = head.length >= 84 && 84 + head.readUInt32LE(80) * 50 === size && head.readUInt32LE(80) > 0
    const ascii = /^\s*solid\b/i.test(head.toString('utf8')) && /\bfacet\s+normal\b/i.test(head.toString('utf8'))
    if (binary || ascii) ext = '.stl'
  } else if (kind === 'images') {
    if (head.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ext = '.png'
    else if (head[0] === 255 && head[1] === 216 && head[2] === 255) ext = '.jpg'
    else if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') ext = '.webp'
  } else if (head.toString('ascii', 0, 5) === '%PDF-') ext = '.pdf'
  if (!ext) throw new Error('Недопустимый формат файла. Используйте STL, PNG, JPEG, WebP или PDF в соответствующем поле.')
  if (kind === 'images' && size > 15 * 1024 * 1024) throw new Error('Размер изображения не должен превышать 15 МБ.')
  if ((kind === 'drawing' || kind === 'cv') && size > 20 * 1024 * 1024) throw new Error('Размер PDF не должен превышать 20 МБ.')
  const name = basename(file.path, '.tmp') + ext
  const { rename } = await import('node:fs/promises')
  await rename(file.path, resolve(filesDir, name))
  file.accepted = name
  return '/api/files/' + name
}
async function cleanup(files) {
  await Promise.all(Object.values(files || {}).flat().map(f => unlink(f.accepted ? resolve(filesDir, f.accepted) : f.path).catch(() => {})))
}
function text(value, max = 8000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}
function ownedUrls(p) {
  return [p.modelUrl, ...(p.images || []), p.drawingUrl].filter(u => u?.startsWith('/api/files/'))
}
async function removeUnused(urls, retained) {
  await Promise.all(urls.filter(u => !retained.includes(u)).map(u => unlink(resolve(filesDir, basename(u))).catch(() => {})))
}
app.post('/api/admin/projects', auth, upload, async (req, res) => save(req, res, null))
app.put('/api/admin/projects/:id', auth, upload, async (req, res) => save(req, res, req.params.id))
async function save(req, res, id) {
  try {
    const old = id ? getProject(id) : null
    if (id && !old) throw new Error('Проект не найден.')
    const input = JSON.parse(req.body.data || '{}')
    if (!text(input.title, 120) || !text(input.description, 300) || !text(input.category, 80)) throw new Error('Укажите название, описание и категорию.')
    const files = req.files || {}
    const kind = input.kind === 'assembly' ? 'assembly' : 'model'
    const modelUrl = kind === 'assembly' ? '' : files.model?.[0] ? await acceptFile(files.model[0], 'model') : old?.modelUrl
    if (kind === 'model' && !modelUrl) throw new Error('Добавьте STL-модель.')
    if (kind === 'assembly' && files.model?.length) throw new Error('Для сборки используйте изображения.')
    const images = (old?.images || []).filter(u => Array.isArray(input.keepImages) && input.keepImages.includes(u))
    for (const f of files.images || []) images.push(await acceptFile(f, 'images'))
    if (kind === 'assembly' && !images.length) throw new Error('Добавьте хотя бы одно изображение сборки.')
    const drawingUrl = files.drawing?.[0] ? await acceptFile(files.drawing[0], 'drawing') : input.removeDrawing ? '' : old?.drawingUrl || ''
    const p = {
      id: id || randomUUID(), title: text(input.title, 120), description: text(input.description, 300),
      category: text(input.category, 80), software: text(input.software, 100) || 'SolidWorks',
      kind, modelUrl: modelUrl || '', images, drawingUrl, reference: false, published: input.published === true,
    }
    for (const key of ['overview', 'objectives', 'components', 'techniques', 'decisions', 'challenges', 'specifications']) p[key] = text(input[key])
    saveProject(p)
    if (old) await removeUnused(ownedUrls(old), ownedUrls(p))
    res.json(p)
  } catch (e) {
    await cleanup(req.files)
    res.status(400).json({ error: e instanceof SyntaxError ? 'Некорректные данные проекта.' : e.message || 'Не удалось сохранить проект.' })
  }
}
app.delete('/api/admin/projects/:id', auth, async (req, res) => {
  const old = getProject(req.params.id)
  if (!old) return res.status(404).json({ error: 'Проект не найден.' })
  db.prepare('DELETE FROM projects WHERE id = ?').run(old.id)
  await removeUnused(ownedUrls(old), [])
  res.json({ ok: true })
})
app.post('/api/admin/profile', auth, upload, async (req, res) => {
  try {
    const input = JSON.parse(req.body.data || '{}')
    const old = JSON.parse(getSetting('profile'))
    const email = text(input.email, 254)
    const linkedin = text(input.linkedin, 300)
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Укажите корректный адрес электронной почты.')
    if (linkedin && !/^https:\/\/(www\.)?linkedin\.com\//i.test(linkedin)) throw new Error('Укажите полную HTTPS-ссылку на LinkedIn.')
    if (!text(input.name, 100)) throw new Error('Укажите имя.')
    const cvUrl = req.files?.cv?.[0] ? await acceptFile(req.files.cv[0], 'cv') : input.removeCv ? '' : old.cvUrl
    const profile = {
      name: text(input.name, 100), email, linkedin, about: text(input.about, 3000), cvUrl,
      skills: Array.isArray(input.skills) ? input.skills.slice(0, 40).map(s => text(s, 80)).filter(Boolean) : [],
    }
    setSetting('profile', JSON.stringify(profile))
    if (old.cvUrl && old.cvUrl !== cvUrl && old.cvUrl.startsWith('/api/files/')) await removeUnused([old.cvUrl], [])
    res.json(profile)
  } catch (e) {
    await cleanup(req.files)
    res.status(400).json({ error: e.message })
  }
})
app.get('/api/files/:name', (req, res) => {
  const name = req.params.name
  if (!/^[a-f0-9-]{36}\.(stl|png|jpg|webp|pdf)$/.test(name)) return res.sendStatus(404)
  const url = '/api/files/' + name
  const profile = JSON.parse(getSetting('profile'))
  const visible = profile.cvUrl === url || listProjects().some(p => p.published && ownedUrls(p).includes(url))
  if (!visible && !session(req)) return res.sendStatus(404)
  const path = resolve(filesDir, name)
  if (!existsSync(path)) return res.sendStatus(404)
  res.type(extname(name))
  res.setHeader('Cache-Control', 'private, max-age=300')
  res.sendFile(path)
})
app.use('/api', (req, res) => res.status(404).json({ error: 'Запрос не найден.' }))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  res.status(400).json({ error: err instanceof multer.MulterError ? 'Превышены ограничения загрузки.' : 'Некорректный запрос.' })
})

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send('User-agent: *\nDisallow: /admin\n' + (origin ? 'Sitemap: ' + origin + '/sitemap.xml\n' : ''))
})
app.get('/sitemap.xml', (req, res) => {
  if (!origin) return res.sendStatus(404)
  const paths = ['/', '/projects', ...listProjects().filter(p => p.published).map(p => '/projects/' + p.id)]
  res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + paths.map(p => '<url><loc>' + escapeHtml(origin + p) + '</loc></url>').join('') + '</urlset>')
})

let vite
if (dev) {
  const { createServer } = await import('vite')
  vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
}
app.get(['/', '/projects', '/projects/:id', '/admin'], async (req, res, next) => {
  try {
    const profile = JSON.parse(getSetting('profile'))
    const project = req.params.id ? getProject(req.params.id) : null
    const valid = !req.params.id || project?.published
    const title = project?.published ? project.title + ' | Инженерное портфолио' : profile.name + ' | Инженерное портфолио'
    const description = project?.published ? project.description : 'Портфолио инженера-конструктора с интерактивными 3D-моделями и инженерными проектами.'
    let html = await readFile(resolve(dev ? 'index.html' : 'dist/index.html'), 'utf8')
    html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(title) + '</title>')
      .replace(/<meta name="description" content="[^"]*"\s*\/>/, '<meta name="description" content="' + escapeHtml(description) + '" />')
    const canonical = origin && valid && req.path !== '/admin' ? '<link rel="canonical" href="' + escapeHtml(origin + req.path) + '" />' : ''
    const extra = canonical + (req.path === '/admin' || !valid ? '<meta name="robots" content="noindex" />' : '')
    html = html.replace('</head>', extra + '</head>')
    if (vite) html = await vite.transformIndexHtml(req.originalUrl, html)
    res.status(valid ? 200 : 404).type('html').send(html)
  } catch (e) { next(e) }
})

if (dev) {
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve('dist')))
  app.get('/{*path}', (req, res) => res.sendFile(resolve('dist/index.html')))
}
app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Portfolio running at http://localhost:${port}`))
