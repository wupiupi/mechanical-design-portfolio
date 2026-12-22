import { lazy, Suspense, useState } from 'react'
import { ArrowLeft, Box, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Project } from '../types'
import { sitePath } from '../site'
const ModelViewer = lazy(() => import('./ModelViewer'))

export default function ProjectDetail({ project }: { project: Project }) {
  const [selectedImage, setSelectedImage] = useState(0)
  const sections: [string, string][] = [
    ['Обзор проекта', project.overview], ['Цели проектирования', project.objectives],
    ['Основные компоненты', project.components], ['Методы моделирования', project.techniques],
    ['Инженерные решения', project.decisions], ['Задачи и решения', project.challenges],
    ['Технические характеристики', project.specifications],
  ]
  return <main className="container detail-page">
    <a className="back-link" href={sitePath('/#projects')}><ArrowLeft size={16}/> К проектам</a>
    <div className="detail-heading">
      <div className="eyebrow"><span/> {project.category}</div>
      <h1>{project.title}</h1>
      <p>{project.description}</p>
      <div className="software-tag"><Box size={14}/> {project.software}</div>
    </div>
    {project.modelUrl ? <><div className="detail-view">
      <Suspense fallback={<div className="viewer-message">Загрузка просмотрщика…</div>}>
        <ModelViewer src={project.modelUrl} label={project.title}/>
      </Suspense>
    </div>
    <p className="viewer-help">Перетаскивание — вращение · Колесо — масштаб · Правая кнопка — перемещение</p></>
      : project.images.length > 0 && <div className="detail-view assembly-gallery">
        <img src={project.images[selectedImage]} alt={`${project.title}, вид ${selectedImage + 1}`}/>
        {project.images.length > 1 && <div className="assembly-controls">
          <button className="icon-button" aria-label="Предыдущее изображение" onClick={() => setSelectedImage(i => (i - 1 + project.images.length) % project.images.length)}><ChevronLeft size={18}/></button>
          <span>{selectedImage + 1} / {project.images.length}</span>
          <button className="icon-button" aria-label="Следующее изображение" onClick={() => setSelectedImage(i => (i + 1) % project.images.length)}><ChevronRight size={18}/></button>
        </div>}
      </div>}
    <section className="engineering-info">
      <div className="section-heading"><div><div className="eyebrow"><span/> Документация проекта</div><h2>Инженерная информация</h2></div></div>
      <div className="info-grid">{sections.filter(([, value]) => value).map(([title, value]) =>
        <article className="info-block" key={title}><h3>{title}</h3><p>{value}</p></article>)}</div>
      {project.drawingUrl && <a className="button secondary" href={project.drawingUrl} target="_blank" rel="noreferrer">Открыть чертёж ↗</a>}
      {project.modelUrl && project.images.length > 0 && <div className="project-images">{project.images.map(url => <a href={url} key={url} target="_blank" rel="noreferrer"><img src={url} alt={project.title + ' — изображение проекта'} loading="lazy"/></a>)}</div>}
    </section>
  </main>
}
