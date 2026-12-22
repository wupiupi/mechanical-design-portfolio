import { sitePath } from '../site'

export function Mark({ size = 38 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path d="M20 2.5 35 11.2v17.6L20 37.5 5 28.8V11.2L20 2.5Z" stroke="currentColor" strokeWidth="2"/>
    <path d="m9.5 25.8 7.3-13.2 4.1 7.3 3.2-5.8 6.4 11.7M13 25.8h14" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
  </svg>
}
export function Brand({ name }: { name: string }) {
  return <a className="brand" href={sitePath('/')} aria-label={`Главная страница портфолио: ${name}`}>
    <span className="brand-mark"><Mark/></span>
    <span className="brand-text"><strong>{name}</strong><small>Инженерное портфолио</small></span>
  </a>
}

