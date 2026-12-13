import type { PartInstance, RobotBlueprint, ArenaDefinition } from './shared'
import { connections } from './workshop/graph'
import { parts } from './catalog'
export { parts, catalog } from './catalog'

const names = [
  'RAMPART',
  'RIPTIDE 07',
  'KOBALT',
  'ROLLBACK',
  'FORGE',
  'SPLIT',
  'VAULT',
  'JACK',
  'BASTION',
  'CRAB',
  'KITE',
  'VULCAN',
]
export const colors = [
  '#ebba29',
  '#ff5817',
  '#348cef',
  '#e54845',
  '#c8cdd0',
  '#48b585',
  '#f69420',
  '#4dbcca',
  '#a4aa47',
  '#d34874',
  '#37bdda',
  '#d35727',
]
const modules = [
  'wedge',
  'horizontal',
  'vertical',
  'drum',
  'hammer',
  'axe',
  'flipper',
  'lifter',
  'ram',
  'claw',
  'saw',
  'drum',
]
function preset(index: number): RobotBlueprint {
  const list: PartInstance[] = []
  const put = (type: string, x: number, y: number, z: number, group = 1) =>
    list.push({
      type,
      id: 'P' + String(list.length + 1).padStart(2, '0'),
      p: [x, y, z],
      rot: [0, 0, 0],
      group,
      direction: 1,
    })
  const tank = index === 8,
    air = index === 10,
    hybrid = index === 11
  put(tank ? 'armored' : 'core', 0, 0, 0)
  put('beam', 0, 0, -0.5)
  put(air || hybrid ? 'pack' : 'power', 0, 0, 0.5)
  for (const s of [-1, 1]) {
    put(air ? 'light' : tank || index === 0 ? 'torque' : index === 5 ? 'speed' : 'motor', s * 0.5, 0, 0)
    put(s === 1 ? 'cooler' : air ? 'gyro' : hybrid ? 'power' : 'block', s * 0.5, 0, 0.5, 2)
    if (tank) put('crawler', s, 0, 0)
    else if (!air)
      for (const z of [-0.5, 0.5]) put(index === 0 || index === 6 ? 'rubber' : 'wheel', s * 0.875, 0, z)
    if (air || hybrid) for (const z of [-0.5, 0.5]) put('vector', s * (air ? 1 : 0.5), hybrid ? 0.75 : 0, z)
  }
  for (const z of [-0.375, 0.375]) put(tank ? 'armor' : air ? 'panel' : 'plate', 0, 0.375, z)
  if (!air && !hybrid) put('booster', 0, 0, 1, 2)
  const tool = modules[index]
  put(tool, 0, 0, -0.75 - parts[tool].size[2] / 2)
  return {
    version: 1,
    id: 'BP' + String(index + 1).padStart(2, '0'),
    name: names[index],
    color: colors[index],
    parts: list,
    connections: connections(list),
  }
}
export const presets = names.map((_, index) => preset(index))
const locations = ['Crash Test', 'Foundry', 'Zero Grip', 'Lunar Lab', 'Magnetic Core', 'Wind Chamber']
const variants = [
  ['Lab', 'Инструментальный полигон', 'Instrumented proving ground'],
  ['Steel Ring', 'Боковые диски и угловые молоты', 'Side discs and corner hammers'],
  ['Press Alley', 'Проезды под прессами', 'Timed overhead presses'],
  ['Turntable', 'Вращающийся центр', 'Rotating centre stage'],
  ['Lift Pits', 'Лифты и провалы', 'Lifts and trapdoors'],
  ['Conveyor Cross', 'Конвейеры и толкатели', 'Conveyors and pushers'],
  ['Ice Oval', 'Лёд с широкими виражами', 'Broad icy turns'],
  ['Grip Islands', 'Островки сцепления', 'Traction patches'],
  ['Thaw Cycle', 'Циклическая оттепель', 'Changing surface grip'],
  ['Frozen Slopes', 'Обледенелые склоны', 'Frozen inclines'],
  ['Polished Bowl', 'Вогнутый ледовый трек', 'Banked ice track'],
  ['Low-G Trial', 'Пониженная гравитация', 'Reduced gravity'],
  ['Moon Chamber', 'Препятствия и зоны посадки', 'Obstacles and landing pads'],
  ['Gravity Cycle', 'Смена гравитации', 'Changing gravity'],
  ['Launch Pads', 'Подбрасывающие платформы', 'Kinetic launch pads'],
  ['Suspended Course', 'Многоуровневый маршрут', 'Elevated route'],
  ['Core Pull', 'Центральный магнит', 'Central magnet'],
  ['Alternating Poles', 'Боковые электромагниты', 'Alternating side magnets'],
  ['Magnetic Floor', 'Магнитные секции пола', 'Magnetic floor zones'],
  ['Sweeping Magnet', 'Подвижный магнит', 'Moving overhead magnet'],
  ['Scrap Storm', 'Стальной мусор и магниты', 'Steel debris and magnetic cycles'],
  ['Crosswind', 'Боковой ветер', 'Constant crosswind'],
  ['Gust Cycle', 'Порывистый ветер', 'Intermittent gusts'],
  ['Opposing Jets', 'Встречные потоки', 'Opposing air streams'],
  ['Updraft', 'Восходящий поток', 'Rising air current'],
]
export const arenas: ArenaDefinition[] = variants.map(([variant, ru, en], id) => {
  const family = Math.ceil(id / 5)
  return {
    id,
    family,
    name: locations[family],
    variant,
    ru,
    en,
    gravity: family === 3 ? (id === 12 ? 1.1 : id === 13 ? 1.62 : 2.25) : 9.81,
    grip: family === 2 ? 0.12 : 0.85,
  }
})
