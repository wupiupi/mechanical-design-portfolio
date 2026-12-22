import { sitePath, staticSite } from './site'
import type { Profile, Project } from './types'

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (staticSite) {
    if (path !== '/portfolio' || (options.method && options.method !== 'GET')) throw new Error('Управление доступно в локальной версии сайта.')
    const response = await fetch(sitePath('/portfolio-data.json'))
    if (!response.ok) throw new Error('Не удалось загрузить портфолио.')
    const data = await response.json() as { profile: Profile; projects: Project[] }
    const asset = (url: string) => url?.startsWith('/portfolio-assets/') ? sitePath(url) : url
    data.profile.cvUrl = asset(data.profile.cvUrl)
    data.projects = data.projects.map(p => ({ ...p, modelUrl: asset(p.modelUrl), images: p.images.map(asset), drawingUrl: p.drawingUrl ? asset(p.drawingUrl) : undefined }))
    return data as T
  }
  const headers = new Headers(options.headers)
  if (options.method && options.method !== 'GET') headers.set('X-Portfolio-Request', '1')
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  let response: Response
  try { response = await fetch('/api' + path, { ...options, headers, credentials: 'same-origin' }) }
  catch { throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.') }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || `Ошибка запроса (${response.status})`)
  }
  return response.json() as Promise<T>
}
