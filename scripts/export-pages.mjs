import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'

// Export only the currently published portfolio. Authentication and sessions stay local.
const root = resolve('.')
const output = resolve(root, 'pages-content')
const staging = resolve(root, '.pages-content-staging')
const backup = resolve(root, '.pages-content-backup')
if (existsSync(staging) || existsSync(backup)) throw new Error('Временная папка экспорта уже существует. Проверьте её перед повторным экспортом.')
const db = new DatabaseSync(resolve(root, 'data/portfolio.sqlite'), { readOnly: true })
try {
  const profile = JSON.parse(db.prepare('SELECT value FROM settings WHERE key = ?').get('profile').value)
  const projects = db.prepare('SELECT body FROM projects ORDER BY rowid DESC').all().map(row => JSON.parse(row.body)).filter(p => p.published)
  const files = new Set()
  function asset(url) {
    if (!url) return ''
    const match = /^\/api\/files\/([a-f0-9-]{36}\.(?:stl|png|jpg|jpeg|webp|pdf))$/i.exec(url)
    if (!match) throw new Error('Неподдерживаемая ссылка на файл в опубликованных данных: ' + url)
    const name = basename(match[1])
    if (!existsSync(resolve(root, 'data/files', name))) throw new Error('Не найден файл: ' + name)
    files.add(name)
    return '/portfolio-assets/' + name
  }
  const publicProfile = { name: profile.name, email: profile.email, linkedin: profile.linkedin, about: profile.about, skills: profile.skills, cvUrl: asset(profile.cvUrl) }
  const publicProjects = projects.map(p => ({
    id: p.id, title: p.title, description: p.description, category: p.category, software: p.software,
    kind: p.kind, modelUrl: asset(p.modelUrl), images: (p.images || []).map(asset), drawingUrl: asset(p.drawingUrl),
    overview: p.overview, objectives: p.objectives, components: p.components, techniques: p.techniques,
    decisions: p.decisions, challenges: p.challenges, specifications: p.specifications, reference: false, published: true,
  }))
  mkdirSync(resolve(staging, 'files'), { recursive: true })
  for (const name of files) copyFileSync(resolve(root, 'data/files', name), resolve(staging, 'files', name))
  writeFileSync(resolve(staging, 'portfolio.json'), JSON.stringify({ profile: publicProfile, projects: publicProjects }, null, 2) + '\n')
  if (existsSync(output)) renameSync(output, backup)
  try { renameSync(staging, output) } catch (error) {
    if (existsSync(backup)) renameSync(backup, output)
    throw error
  }
  if (existsSync(backup)) rmSync(backup, { recursive: true })
  console.log(`Экспортировано проектов: ${projects.length}, файлов: ${files.size}.`)
} finally {
  db.close()
}
