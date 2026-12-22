import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync, readFileSync, copyFileSync, constants } from 'node:fs'
import { resolve } from 'node:path'
import { initialProfile } from './seed.js'

export const dataDir = resolve(process.env.DATA_DIR || 'data')
export const filesDir = resolve(dataDir, 'files')
mkdirSync(filesDir, { recursive: true })
export const db = new DatabaseSync(resolve(dataDir, 'portfolio.sqlite'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
`)
export function getSetting(key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value
}
export function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, value)
}
export function saveProject(project) {
  db.prepare('INSERT OR REPLACE INTO projects (id,body) VALUES (?,?)').run(project.id, JSON.stringify(project))
}
export function getProject(id) {
  const row = db.prepare('SELECT body FROM projects WHERE id = ?').get(id)
  return row ? JSON.parse(row.body) : null
}
export function listProjects() {
  return db.prepare('SELECT body FROM projects ORDER BY rowid DESC').all().map(row => JSON.parse(row.body))
}
if (!getSetting('initialized')) {
  setSetting('profile', JSON.stringify(initialProfile))
  setSetting('initialized', '1')
}

// Remove only the original, explicitly marked demonstration records.
for (const id of ['bearing-housing', 'spur-gear', 'mounting-bracket']) {
  const project = getProject(id)
  if (project?.reference === true) db.prepare('DELETE FROM projects WHERE id = ?').run(id)
}
const profile = JSON.parse(getSetting('profile') || '{}')
if (profile.name === 'Your Name') profile.name = initialProfile.name
if (profile.about === 'I am transitioning into mechanical engineering, with a focus on 3D CAD modeling and the development of practical mechanical designs. I am interested in how components are designed, assembled, and prepared for manufacturing.') profile.about = initialProfile.about
if (JSON.stringify(profile.skills) === JSON.stringify(['3D CAD Modeling', 'Mechanical Design', '3D Assemblies', 'Engineering Drawings', 'GD&T and Tolerances', 'SolidWorks'])) profile.skills = initialProfile.skills
setSetting('profile', JSON.stringify(profile))

export function installContent({ updateExisting = false } = {}) {
  const manifest = resolve('content/projects.json')
  if (!existsSync(manifest)) return
  const projects = JSON.parse(readFileSync(manifest, 'utf8'))
  for (const project of [...projects].reverse()) {
    if (getProject(project.id) && !updateExisting) continue
    for (const url of [project.modelUrl, ...project.images].filter(Boolean)) {
      const name = url.split('/').pop()
      if (!/^[a-f0-9-]{36}\.(stl|png|jpg|webp)$/.test(name)) continue
      const destination = resolve(filesDir, name)
      if (!existsSync(destination)) copyFileSync(resolve('content/files', name), destination, constants.COPYFILE_EXCL)
    }
    saveProject(project)
  }
}
if (!getSetting('solidworksContentInstalled') && existsSync(resolve('content/projects.json'))) {
  installContent()
  setSetting('solidworksContentInstalled', '1')
}
