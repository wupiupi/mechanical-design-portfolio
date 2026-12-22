export type Project = {
  id: string
  title: string
  description: string
  category: string
  software: string
  modelUrl: string
  kind?: 'model' | 'assembly'
  images: string[]
  drawingUrl?: string
  overview: string
  objectives: string
  components: string
  techniques: string
  decisions: string
  challenges: string
  specifications: string
  reference: boolean
  published: boolean
}

export type Profile = {
  name: string
  email: string
  linkedin: string
  about: string
  skills: string[]
  cvUrl: string
}

export const defaultProfile: Profile = {
  name: 'Павел Макей',
  email: '',
  linkedin: '',
  about: 'Я развиваюсь в области машиностроения и 3D-моделирования. Меня интересуют проектирование механических компонентов, сборка изделий и подготовка моделей к изготовлению.',
  skills: ['3D-моделирование в САПР', 'Механическое проектирование', '3D-сборки', 'Инженерные чертежи', 'Геометрические допуски и посадки', 'SolidWorks'],
  cvUrl: '',
}
