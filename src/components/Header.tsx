import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Brand } from './Brand'
import { currentPath, sitePath } from '../site'

export default function Header({ name }: { name: string }) {
  const [open, setOpen] = useState(false)
  const links = [['Главная', 'home'], ['Обо мне', 'about'], ['Проекты', 'projects'], ['Навыки', 'skills'], ['Контакты', 'contact']]
  const [active, setActive] = useState(location.hash.slice(1) || (currentPath().startsWith('/projects') ? 'projects' : 'home'))
  useEffect(() => {
    if (currentPath() !== '/') return
    let frame = 0
    const update = () => {
      frame = 0
      let current = 'home'
      for (const id of ['about', 'projects', 'skills', 'contact']) {
        const element = document.getElementById(id)
        if (element && element.getBoundingClientRect().top <= 130) current = id
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2 && window.scrollY > 0) current = 'contact'
      setActive(current)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return <header className="site-header">
    <div className="header-inner">
      <Brand name={name}/>
      <button className="mobile-menu" aria-label="Открыть или закрыть меню" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      <nav className={open ? 'main-nav open' : 'main-nav'} aria-label="Основная навигация">
        {links.map(([label, id]) => <a key={id} href={sitePath(id === 'home' ? '/' : '/#' + id)}
          className={active === id ? 'active' : ''} onClick={() => { setActive(id); setOpen(false) }}>{label}</a>)}
      </nav>
    </div>
  </header>
}
