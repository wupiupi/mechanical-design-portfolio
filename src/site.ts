export const staticSite = import.meta.env.VITE_STATIC_PORTFOLIO === 'true'
const base = import.meta.env.BASE_URL.replace(/\/$/, '')

export function sitePath(path: string) {
  return base + (path.startsWith('/') ? path : '/' + path)
}

export function currentPath() {
  const path = location.pathname
  const relative = base && (path === base || path.startsWith(base + '/')) ? path.slice(base.length) : path
  return relative.replace(/\/$/, '') || '/'
}
