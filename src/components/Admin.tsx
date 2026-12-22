import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, LogOut, Plus, Pencil, Trash2, Save } from 'lucide-react'
import { api } from '../api'
import type { Profile, Project } from '../types'

const blank: Project = {
  id: '', title: '', description: '', category: '', software: 'SolidWorks',
  modelUrl: '', images: [], overview: '', objectives: '', components: '',
  techniques: '', decisions: '', challenges: '', specifications: '', reference: false, published: false,
}
const detailFields: [keyof Project, string][] = [
  ['overview', 'Обзор проекта'], ['objectives', 'Цели проектирования'], ['components', 'Основные компоненты'],
  ['techniques', 'Методы моделирования'], ['decisions', 'Инженерные решения'],
  ['challenges', 'Задачи и решения'], ['specifications', 'Технические характеристики'],
]

export default function Admin({ profile }: { profile: Profile }) {
  const [currentProfile, setCurrentProfile] = useState(profile)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [projects, setProjects] = useState<Project[]>([])
  const [editing, setEditing] = useState<Project | null>(null)
  const [tab, setTab] = useState<'projects' | 'profile'>('projects')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = async () => setProjects(await api<Project[]>('/admin/projects'))
  useEffect(() => {
    api<{ authenticated: boolean }>('/session').then(async s => {
      setSignedIn(s.authenticated)
      if (s.authenticated) await refresh()
    }).catch(e => { setSignedIn(false); setMessage(e.message) })
  }, [])
  async function login(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('')
    try {
      await api('/login', { method: 'POST', body: JSON.stringify({ password }) })
      setPassword(''); setSignedIn(true); await refresh()
    } catch (e) { setMessage((e as Error).message) } finally { setBusy(false) }
  }
  async function logout() {
    try { await api('/logout', { method: 'POST' }); setSignedIn(false); setEditing(null); setMessage('') }
    catch (e) { setMessage((e as Error).message) }
  }
  async function remove(p: Project) {
    if (!confirm(`Удалить проект «${p.title}» и его файлы? Это действие нельзя отменить.`)) return
    try { await api('/admin/projects/' + p.id, { method: 'DELETE' }); await refresh(); setMessage('Проект удалён.') }
    catch (e) { setMessage((e as Error).message) }
  }
  if (signedIn === null) return <main className="container loading-page">Проверка сеанса…</main>
  if (!signedIn) return <main className="container admin-login">
    <a className="back-link" href="/"><ArrowLeft size={16}/> Главная страница</a>
    <div className="admin-panel"><div className="eyebrow"><span/> Закрытый раздел</div><h1>Вход администратора</h1>
      <form onSubmit={login}><label>Пароль<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}/></label>
        {message && <p className="form-message" role="alert">{message}</p>}
        <button className="button primary" disabled={busy}>{busy ? 'Вход…' : 'Войти'}</button>
      </form>
    </div>
  </main>
  return <main className="container admin-page">
    <div className="section-heading"><div><div className="eyebrow"><span/> Закрытый раздел</div><h1>Управление портфолио</h1></div>
      <button className="button secondary" onClick={logout}><LogOut size={16}/> Выйти</button></div>
    {message && <p className="form-message" role="status">{message}</p>}
    {editing ? <ProjectEditor key={editing.id || 'new'} project={editing}
      onCancel={() => { setEditing(null); setMessage('') }}
      onSaved={async () => { setEditing(null); setMessage('Проект сохранён.'); await refresh() }}/>
      : <>
        <div className="admin-tabs"><button className={tab === 'projects' ? 'selected' : ''} onClick={() => { setTab('projects'); setMessage('') }}>Проекты</button>
          <button className={tab === 'profile' ? 'selected' : ''} onClick={() => { setTab('profile'); setMessage('') }}>Профиль и навыки</button></div>
        {tab === 'projects' ? <section className="admin-panel">
          <div className="section-heading"><h2>Проекты</h2><button className="button primary" onClick={() => { setEditing({ ...blank }); setMessage('') }}><Plus size={16}/> Добавить проект</button></div>
          {projects.map(p => <div className="admin-row" key={p.id}><div><strong>{p.title}</strong><small>{p.category} · {p.published ? 'Опубликован' : 'Черновик'}</small></div>
            <div className="row-actions"><button className="button secondary" onClick={() => { setEditing(p); setMessage('') }}><Pencil size={15}/> Изменить</button>
              <button className="icon-button danger" aria-label={`Удалить ${p.title}`} onClick={() => remove(p)}><Trash2 size={16}/></button></div>
          </div>)}
          {!projects.length && <p className="muted">Проектов пока нет.</p>}
        </section> : <ProfileEditor profile={currentProfile} onSaved={p => { setCurrentProfile(p); setMessage('Профиль сохранён.') }}/>}
      </>}
  </main>
}

function ProjectEditor({ project, onCancel, onSaved }: { project: Project; onCancel: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({ ...project })
  const [model, setModel] = useState<File | null>(null)
  const [images, setImages] = useState<File[]>([])
  const [drawing, setDrawing] = useState<File | null>(null)
  const [removeDrawing, setRemoveDrawing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key: keyof Project, value: string | boolean) => setForm(f => ({ ...f, [key]: value }))
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    const body = new FormData()
    body.set('data', JSON.stringify({ ...form, keepImages: form.images, removeDrawing }))
    if (model) body.set('model', model)
    images.forEach(f => body.append('images', f))
    if (drawing) body.set('drawing', drawing)
    try {
      await api('/admin/projects' + (project.id ? '/' + project.id : ''), { method: project.id ? 'PUT' : 'POST', body })
      await onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return <form className="admin-panel editor" onSubmit={submit}>
    <h2>{project.id ? 'Редактировать проект' : 'Добавить проект'}</h2>
    <div className="form-grid">
      {([['title', 'Название проекта'], ['category', 'Категория'], ['software', 'САПР']] as const).map(([key, label]) =>
        <label key={key}>{label}<input required={key !== 'software'} maxLength={120} value={form[key]} onChange={e => update(key, e.target.value)}/></label>)}
    </div>
    <label>Краткое описание<textarea required maxLength={300} value={form.description} onChange={e => update('description', e.target.value)}/></label>
    <label>Тип проекта<select value={form.kind || 'model'} onChange={e => { setModel(null); setForm(f => ({ ...f, kind: e.target.value as 'model' | 'assembly' })) }}>
      <option value="model">3D-модель STL</option><option value="assembly">Сборка в изображениях</option>
    </select></label>
    <div className="form-grid">
      {form.kind !== 'assembly' && <label>Модель STL {project.id && '(при замене)'}<input type="file" accept=".stl" required={!project.modelUrl} onChange={e => setModel(e.target.files?.[0] || null)}/></label>}
      <label>Изображения проекта<input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => setImages(Array.from(e.target.files || []))}/></label>
      <label>Чертёж PDF<input type="file" accept=".pdf" onChange={e => setDrawing(e.target.files?.[0] || null)}/></label>
    </div>
    {form.images.length > 0 && <div className="existing-images">{form.images.map(url => <div key={url}><img src={url} alt="Изображение проекта"/><button type="button" onClick={() => setForm(f => ({ ...f, images: f.images.filter(u => u !== url) }))}>Удалить</button></div>)}</div>}
    {project.drawingUrl && <label className="check-label"><input type="checkbox" checked={removeDrawing} onChange={e => setRemoveDrawing(e.target.checked)}/> Удалить текущий чертёж</label>}
    {detailFields.map(([key, label]) => <label key={key}>{label}<textarea maxLength={8000} value={String(form[key] || '')} onChange={e => update(key, e.target.value)}/></label>)}
    <label className="check-label"><input type="checkbox" checked={form.published} onChange={e => update('published', e.target.checked)}/> Опубликовать в портфолио</label>
    {error && <p className="form-message" role="alert">{error}</p>}
    <div className="row-actions"><button className="button primary" disabled={busy}><Save size={16}/> {busy ? 'Сохранение…' : 'Сохранить проект'}</button>
      <button type="button" className="button secondary" onClick={onCancel}>Отмена</button></div>
  </form>
}

function ProfileEditor({ profile, onSaved }: { profile: Profile; onSaved: (profile: Profile) => void }) {
  const [form, setForm] = useState(profile)
  const [skills, setSkills] = useState(profile.skills.join('\n'))
  const [cv, setCv] = useState<File | null>(null)
  const [removeCv, setRemoveCv] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    const input = e.currentTarget as HTMLFormElement
    const body = new FormData()
    body.set('data', JSON.stringify({ ...form, skills: skills.split('\n'), removeCv }))
    if (cv) body.set('cv', cv)
    try {
      const saved = await api<Profile>('/admin/profile', { method: 'POST', body })
      setForm(saved); setSkills(saved.skills.join('\n')); setCv(null); setRemoveCv(false); onSaved(saved)
      const file = input.querySelector('input[type=file]') as HTMLInputElement | null
      if (file) file.value = ''
    }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return <form className="admin-panel editor" onSubmit={submit}>
    <h2>Профиль и навыки</h2>
    {([['name', 'Имя'], ['email', 'Электронная почта'], ['linkedin', 'Ссылка на LinkedIn']] as const).map(([key, label]) =>
      <label key={key}>{label}<input required={key === 'name'} type={key === 'email' ? 'email' : 'text'} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}/></label>)}
    <label>О себе<textarea value={form.about} onChange={e => setForm(f => ({ ...f, about: e.target.value }))}/></label>
    <label>Навыки, по одному в строке<textarea rows={7} value={skills} onChange={e => setSkills(e.target.value)}/></label>
    <label>Резюме PDF<input type="file" accept=".pdf" onChange={e => setCv(e.target.files?.[0] || null)}/></label>
    {form.cvUrl && <label className="check-label"><input type="checkbox" checked={removeCv} onChange={e => setRemoveCv(e.target.checked)}/> Удалить текущее резюме</label>}
    {error && <p className="form-message" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}><Save size={16}/> {busy ? 'Сохранение…' : 'Сохранить профиль'}</button>
  </form>
}
