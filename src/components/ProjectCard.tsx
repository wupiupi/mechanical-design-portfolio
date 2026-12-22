import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Box } from 'lucide-react'
import type { Project } from '../types'
import { sitePath } from '../site'
const ModelViewer = lazy(() => import('./ModelViewer'))

export default function ProjectCard({ project, index }: { project: Project; index: number }) {
  const visual = useRef<HTMLAnchorElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!visual.current) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '250px' })
    observer.observe(visual.current)
    return () => observer.disconnect()
  }, [])
  return <article className="project-card">
    <a ref={visual} className="card-visual" href={sitePath('/projects/' + project.id)} aria-label={`Открыть проект «${project.title}»`}>
      {project.images[0] ? <img src={project.images[0]} alt={project.title} loading="lazy"/> :
        near && <Suspense fallback={<div className="viewer-message">Загрузка предпросмотра…</div>}>
          <ModelViewer src={project.modelUrl} label={project.title} variant="thumbnail"/>
        </Suspense>}
      <span className="card-index">{String(index + 1).padStart(2, '0')}</span>
      <span className="card-cube"><Box size={15}/></span>
    </a>
    <div className="card-body">
      <div className="card-category">{project.category}</div>
      <h3>{project.title}</h3>
      <p>{project.description}</p>
      <div className="card-footer">
        <span className="software-tag"><Box size={13}/> {project.software}</span>
        <a className="card-link" href={sitePath('/projects/' + project.id)}>{project.kind === 'assembly' ? 'Смотреть сборку' : 'Смотреть 3D-модель'} <ArrowUpRight size={16}/></a>
      </div>
    </div>
  </article>
}
