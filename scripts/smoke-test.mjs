import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { randomBytes, randomInt } from 'node:crypto'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'portfolio-test-'))
const port = randomInt(42000, 52000)
const password = randomBytes(24).toString('hex')
const env = { ...process.env, DATA_DIR: dir, ADMIN_PASSWORD: password, PORT: String(port), HOST: '127.0.0.1', PUBLIC_ORIGIN: '' }
let server
try {
  execFileSync(process.execPath, ['server/setup-admin.js'], { env, stdio: 'pipe' })
  server = spawn(process.execPath, ['server/index.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let logs = ''
  server.stderr.on('data', b => { logs += b })
  const base = 'http://127.0.0.1:' + port
  let ready = false
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/api/portfolio')).ok) { ready = true; break } } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  assert.ok(ready, 'Server did not start: ' + logs)
  const request = (path, method, body, cookie) => fetch(base + '/api' + path, {
    method, body,
    headers: { 'X-Portfolio-Request': '1', ...(cookie ? { Cookie: cookie } : {}), ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) },
  })
  assert.equal((await request('/admin/projects', 'GET')).status, 401)
  assert.equal((await fetch(base + '/api/login', { method: 'POST' })).status, 403)
  const login = await request('/login', 'POST', JSON.stringify({ password }))
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  assert.equal((await request('/session', 'GET', undefined, cookie)).status, 200)
  const form = new FormData()
  form.set('data', JSON.stringify({ title: 'Upload test', description: 'Test geometry', category: 'Test', published: false }))
  const content = JSON.parse(readFileSync('content/projects.json', 'utf8'))
  const model = content.find(p => p.modelUrl).modelUrl.split('/').pop()
  form.set('model', new Blob([readFileSync('content/files/' + model)]), 'model.stl')
  const created = await request('/admin/projects', 'POST', form, cookie)
  assert.equal(created.status, 200, await created.clone().text())
  const project = await created.json()
  assert.equal((await fetch(base + project.modelUrl)).status, 404)
  const publish = new FormData()
  publish.set('data', JSON.stringify({ ...project, published: true, keepImages: [] }))
  assert.equal((await request('/admin/projects/' + project.id, 'PUT', publish, cookie)).status, 200)
  assert.equal((await fetch(base + project.modelUrl)).status, 200)
  assert.ok((await (await fetch(base + '/api/portfolio')).json()).projects.some(p => p.id === project.id))
  assert.equal((await request('/admin/projects/' + project.id, 'DELETE', undefined, cookie)).status, 200)
  assert.equal((await fetch(base + project.modelUrl)).status, 404)
  const assembly = new FormData()
  assembly.set('data', JSON.stringify({ title: 'Проверка сборки', description: 'Проверка изображений', category: 'Сборка', kind: 'assembly', published: true }))
  const image = content.find(p => p.kind === 'assembly').images[0].split('/').pop()
  assembly.append('images', new Blob([readFileSync('content/files/' + image)]), 'assembly.png')
  const savedAssembly = await request('/admin/projects', 'POST', assembly, cookie)
  assert.equal(savedAssembly.status, 200, await savedAssembly.clone().text())
  const assemblyProject = await savedAssembly.json()
  assert.equal(assemblyProject.modelUrl, '')
  assert.equal((await fetch(base + assemblyProject.images[0])).status, 200)
  assert.equal((await request('/admin/projects/' + assemblyProject.id, 'DELETE', undefined, cookie)).status, 200)
  assert.equal((await request('/logout', 'POST', undefined, cookie)).status, 200)
  assert.equal((await request('/admin/projects', 'GET', undefined, cookie)).status, 401)
  console.log('Smoke test passed: authentication, upload, publication, file access, deletion, and logout.')
} finally {
  if (server && server.exitCode === null) {
    server.kill()
    await new Promise(r => server.once('exit', r))
  }
  if (resolve(dir).startsWith(resolve(tmpdir()) + sep + 'portfolio-test-')) rmSync(dir, { recursive: true, force: true })
}
