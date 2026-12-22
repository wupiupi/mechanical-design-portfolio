import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const base = '/' + (process.env.PAGES_BASE || '').split('/').filter(Boolean).join('/') + '/'
const normalizedBase = base === '//' ? '/' : base
const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--base', normalizedBase], {
  stdio: 'inherit', env: { ...process.env, VITE_STATIC_PORTFOLIO: 'true' },
})
if (build.status !== 0) process.exit(build.status || 1)
const content = resolve('pages-content')
const dist = resolve('dist')
const data = JSON.parse(readFileSync(resolve(content, 'portfolio.json'), 'utf8'))
cpSync(resolve(content, 'files'), resolve(dist, 'portfolio-assets'), { recursive: true })
cpSync(resolve(content, 'portfolio.json'), resolve(dist, 'portfolio-data.json'))
const html = readFileSync(resolve(dist, 'index.html'), 'utf8')
const escape = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
function page(path, title, description) {
  const folder = resolve(dist, path)
  mkdirSync(folder, { recursive: true })
  const rendered = html.replace(/<title>.*?<\/title>/s, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${escape(description)}"/>`)
  writeFileSync(resolve(folder, 'index.html'), rendered)
}
page('', data.profile.name + ' | Инженерное портфолио', 'Портфолио инженера-конструктора ' + data.profile.name)
page('projects', 'Проекты | Инженерное портфолио', 'Галерея инженерных проектов')
for (const project of data.projects) {
  if (!/^[a-zA-Z0-9_-]+$/.test(project.id)) throw new Error('Недопустимый идентификатор проекта')
  page('projects/' + project.id, project.title + ' | Инженерное портфолио', project.description)
}
writeFileSync(resolve(dist, '.nojekyll'), '')
