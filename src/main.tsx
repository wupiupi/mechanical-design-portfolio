import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowRight, ArrowUpRight, Box, Download, Expand, Mail, Mouse, RotateCcw, Linkedin, Layers3, Ruler, Settings2, PenTool, Blocks, CircleDashed } from 'lucide-react'
import Header from './components/Header'
import ProjectCard from './components/ProjectCard'
import ProjectDetail from './components/ProjectDetail'
import { Mark } from './components/Brand'
import { api } from './api'
import { currentPath, sitePath, staticSite } from './site'
import { defaultProfile, type Profile, type Project } from './types'
import './styles.css'

const ModelViewer = lazy(() => import('./components/ModelViewer'))
const Admin = lazy(() => import('./components/Admin'))
type Portfolio = { profile: Profile; projects: Project[] }

function Hero({ projects, name }: { projects: Project[]; name: string }) {
  const featured = projects.find(p => p.modelUrl) || projects[0]
  return <section className="hero container" id="home">
    <div className="hero-copy">
      <div className="eyebrow"><span/> {name} / Инженерное портфолио</div>
      <h1>Инженер-<br/>конструктор</h1>
      <div className="hero-subtitle"><span className="subtitle-line"/>3D-дизайнер САПР</div>
      <p>Я проектирую механические детали и сборки, уделяя внимание функциональной геометрии, точности и практическим инженерным решениям.</p>
      <div className="hero-actions">
        <a className="button primary" href="#projects">Смотреть проекты <ArrowDown size={17}/></a>
        <a className="button secondary" href="#contact">Связаться <ArrowUpRight size={17}/></a>
      </div>
      <a className="text-link pdf-link" href={sitePath('/portfolio.pdf')} download="Павел-Макей-Портфолио.pdf"><Download size={16}/> Скачать портфолио PDF</a>
    </div>
    <div className="hero-viewport">
      <div className="viewport-grid"/>
      <div className="viewport-top"><span><span className="live-dot"/> Окно САПР</span>
        {featured && <a href={sitePath('/projects/' + featured.id)} aria-label="Открыть проект" title="Открыть проект"><Expand size={16}/></a>}
      </div>
      {featured ? <>
        <div className="hero-model">{featured.modelUrl ? <Suspense fallback={<div className="viewer-message">Загрузка просмотрщика…</div>}>
          <ModelViewer src={featured.modelUrl} label={featured.title} variant="hero"/>
        </Suspense> : featured.images[0] && <img className="assembly-hero-image" src={featured.images[0]} alt={featured.title}/>}</div>
        <div className="viewport-bottom">
          <div><strong>{featured.title}</strong><small>{featured.modelUrl ? 'STL-модель' : 'Изображение сборки'}</small></div>
          {featured.modelUrl && <span className="rotate-hint"><Mouse size={15}/> Перетаскивайте для вращения</span>}
        </div>
      </> : <div className="viewer-message">Пока нет опубликованных проектов.</div>}
    </div>
  </section>
}

function Gallery({ projects, all = false }: { projects: Project[]; all?: boolean }) {
  const [category, setCategory] = useState('Все категории')
  const categories = [...new Set(projects.map(p => p.category))]
  const filtered = projects.filter(p => category === 'Все категории' || p.category === category)
  const shown = all ? filtered : filtered.slice(0, 3)
  return <section className={'gallery-section ' + (all ? 'gallery-page' : '')} id="projects">
    <div className="container">
      <div className="section-heading">
        <div><div className="eyebrow"><span/> Галерея проектов</div><h2>{all ? 'Все проекты' : 'Избранные проекты'}</h2></div>
        <div className="gallery-tools">
          {all ? <select aria-label="Фильтр по категории" value={category} onChange={e => setCategory(e.target.value)}>
            <option>Все категории</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select> : <a className="text-link" href={sitePath('/projects')}>Все проекты <ArrowRight size={16}/></a>}
        </div>
      </div>
      {shown.length ? <div className="project-grid">{shown.map((p, i) => <ProjectCard key={p.id} project={p} index={i}/>)}</div>
        : <div className="empty-state">Нет доступных проектов.</div>}
    </div>
  </section>
}

const skillIcons = [Box, Settings2, Layers3, PenTool, Ruler, Blocks, CircleDashed]
function ProfileSections({ profile }: { profile: Profile }) {
  return <>
    <section className="about-section container" id="about">
      <div><div className="eyebrow"><span/> Профессиональный профиль</div><h2>Обо мне</h2></div>
      <div className="about-copy"><p>{profile.about}</p></div>
    </section>
    <section className="skills-section" id="skills"><div className="container">
      <div className="section-heading"><div><div className="eyebrow"><span/> Технические компетенции</div><h2>Инженерные навыки</h2></div></div>
      <div className="skills-grid">{profile.skills.map((skill, i) => {
        const Icon = skillIcons[i % skillIcons.length]
        return <div className="skill-item" key={skill + i}><Icon size={21}/><span>{skill}</span></div>
      })}</div>
    </div></section>
    <section className="contact-section container" id="contact">
      <div><div className="eyebrow"><span/> Контакты</div><h2>Связаться со мной</h2><p>Для обсуждения инженерных вакансий и проектов.</p></div>
      <div className="contact-actions">
        <a className="button secondary" href={sitePath('/portfolio.pdf')} download="Павел-Макей-Портфолио.pdf"><Download size={17}/> Портфолио PDF</a>
        {profile.email && <a className="button primary" href={'mailto:' + profile.email}><Mail size={17}/> {profile.email}</a>}
        {profile.linkedin && <a className="button secondary" href={profile.linkedin} target="_blank" rel="noreferrer"><Linkedin size={17}/> LinkedIn <ArrowUpRight size={15}/></a>}
        {profile.cvUrl ? <a className="button secondary" href={profile.cvUrl} download><Download size={17}/> Скачать резюме</a>
          : <button className="button secondary" disabled><Download size={17}/> Резюме пока недоступно</button>}
        {!profile.email && !profile.linkedin && <p className="muted">Контактные данные пока не добавлены.</p>}
      </div>
    </section>
  </>
}

function App() {
  const [data, setData] = useState<Portfolio>({ profile: defaultProfile, projects: [] })
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const path = currentPath()
  useEffect(() => {
    api<Portfolio>('/portfolio').then(result => { setData(result); setLoaded(true) })
      .catch(() => { setError('Не удалось загрузить портфолио. Обновите страницу.'); setLoaded(true) })
  }, [])
  useEffect(() => {
    if (loaded && location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
  }, [loaded])
  const project = path.startsWith('/projects/') ? data.projects.find(p => p.id === decodeURIComponent(path.slice(10))) : undefined
  useEffect(() => {
    document.title = project ? project.title + ' | Инженерное портфолио' : data.profile.name + ' | Инженерное портфолио'
  }, [project, data.profile.name])
  return <>
    <Header name={data.profile.name}/>
    {error ? <main className="container loading-page"><p role="alert">{error}</p></main>
      : !loaded ? <main className="container loading-page"><span className="spinner"/> Загрузка портфолио…</main>
      : path === '/admin' && !staticSite ? <Suspense fallback={<main className="container loading-page">Загрузка…</main>}><Admin profile={data.profile}/></Suspense>
      : path === '/' ? <main><Hero projects={data.projects} name={data.profile.name}/><Gallery projects={data.projects}/><ProfileSections profile={data.profile}/></main>
      : path === '/projects' ? <main><Gallery projects={data.projects} all/></main>
      : project ? <ProjectDetail project={project}/>
      : <main className="container loading-page"><h1>Проект не найден</h1><a className="button secondary" href={sitePath('/#projects')}>К проектам</a></main>}
    <footer className="site-footer"><div className="container footer-inner"><div><Mark size={24}/> <span>{data.profile.name} · Инженерное портфолио</span></div>{!staticSite && <a href="/admin">Вход для администратора</a>}</div></footer>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
