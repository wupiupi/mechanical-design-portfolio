import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { createHash } from 'node:crypto'

const root = resolve('data/solidworks-export')
const records = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''))
const content = resolve('content')
const assets = resolve(content, 'files')
mkdirSync(assets, { recursive: true })
const folders = {
  'Desk Lamp': 'Настольная лампа',
  'Gearbox differential': 'Дифференциал редуктора',
  'Kalmar CD shelf': 'Полка для компакт-диска Kalmar',
  'KitchenCupoard': 'Кухонный шкаф',
  'Simple Robotic Arm': 'Роботизированный манипулятор',
  'Training': 'Учебное моделирование',
}
const names = {
  'Desk Lamp': { Body: 'Корпус', holder_2: 'Держатель 2.0', 'Lamp Holder': 'Держатель лампы', LED: 'Светодиод', Pin: 'Штифт' },
  'Gearbox differential': {},
  'Kalmar CD shelf': { button: 'Кнопка', 'CD giver': 'Механизм подачи диска', CD: 'Компакт-диск', Cut: 'Деталь 01' },
  KitchenCupoard: { Door: 'Дверца', DoorWindow: 'Окно дверцы', LowerPart: 'Нижняя часть', LowerStand: 'Нижняя опора', UpperPart: 'Верхняя часть', UpperPartShelf: 'Верхняя полка 1', UpperPartShelve: 'Верхняя полка 2' },
  'Simple Robotic Arm': { 'Arm (left)': 'Левый рычаг', Body: 'Корпус', Gear_arm_left: 'Левая зубчатая деталь рычага', Gear_arm_right: 'Правая зубчатая деталь рычага', Gear_torque: 'Зубчатая деталь привода', Helping_arm: 'Вспомогательный рычаг' },
}
function asset(record, name) {
  const source = resolve(record.destination, name)
  if (!existsSync(source)) throw new Error('Нет экспортированного файла: ' + source)
  const hex = createHash('sha256').update(record.id + ':' + name).digest('hex').slice(0, 32)
  const uuid = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-')
  const filename = uuid + '.' + name.split('.').pop()
  copyFileSync(source, resolve(assets, filename))
  return '/api/files/' + filename
}
const projects = records.map(record => {
  const folder = folders[record.folder] || record.folder
  const assembly = record.kind === 2
  const file = record.file
  const title = assembly ? folder : record.folder === 'Training' ? 'Учебная деталь ' + (file.match(/\d+/)?.[0] || file).padStart(2, '0')
    : folder + ' · ' + (names[record.folder]?.[file] || names[record.folder]?.[file.replace('_2.0', '_2')] || file)
  return {
    id: record.id, title, kind: assembly ? 'assembly' : 'model',
    description: assembly ? 'Сборка SolidWorks. Изображения в изометрии, спереди и сверху.' : 'Трёхмерная модель детали SolidWorks из проекта «' + folder + '».',
    category: assembly ? 'Сборка' : record.folder === 'Training' ? 'Учебная деталь' : 'Деталь',
    software: 'SolidWorks',
    modelUrl: assembly ? '' : asset(record, 'model.stl'),
    images: assembly ? ['iso.png', 'front.png', 'top.png'].map(name => asset(record, name)) : [],
    overview: 'Исходный документ SolidWorks — ' + file + (assembly ? '.SLDASM' : '.SLDPRT') + '. Папка проекта — «' + folder + '».',
    objectives: '', components: '', techniques: '', decisions: '', challenges: '', specifications: '',
    reference: false, published: true,
  }
})
const priority = p => p.title === 'Роботизированный манипулятор' && p.kind === 'assembly' ? 0
  : p.title === 'Дифференциал редуктора' && p.kind === 'assembly' ? 1
  : p.title === 'Дифференциал редуктора · G 40' ? 2 : p.kind === 'assembly' ? 3 : 4
projects.sort((a, b) => priority(a) - priority(b) || a.title.localeCompare(b.title, 'ru', { numeric: true }))
writeFileSync(resolve(content, 'projects.json'), JSON.stringify(projects, null, 2) + '\n')
const { installContent } = await import('../server/store.js')
installContent({ updateExisting: process.argv.includes('--update') })
console.log('Импортировано проектов: ' + projects.length)
