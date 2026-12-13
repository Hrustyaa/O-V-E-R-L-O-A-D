import type { Category, PartDefinition, V } from './shared'

// Dimensions are counts of quarter-metre grid cells. SI values everywhere else.
export const catalog: PartDefinition[] = []
function add(
  cat: Category,
  id: string,
  ru: string,
  en: string,
  cells: V,
  mass: number,
  price: number,
  hp: number,
  strength: number,
  material = 'steel',
  power = 0,
  force = 0,
  speed = 0,
  heat = 0,
  range = 0,
  capacity = 0,
  grip = 1,
) {
  catalog.push({
    id,
    cat,
    ru,
    en,
    size: cells.map((x) => x / 4) as V,
    mass,
    price,
    hp,
    strength,
    material,
    power,
    force,
    speed,
    heat,
    range,
    capacity,
    grip,
    magnetic: !['alloy', 'carbon', 'rubber'].includes(material),
  })
}
const cube: V = [2, 2, 2],
  top: V = [6, 1, 3],
  front: V = [6, 2, 2],
  wheel: V = [1, 3, 3],
  tool: V = [4, 2, 3]
add('core', 'core', 'Ядро управления', 'Control core', cube, 9, 420, 185, 500)
add('core', 'armored', 'Бронированное ядро', 'Armored core', cube, 16, 740, 290, 680)
add('frame', 'light', 'Лёгкий блок', 'Light frame', cube, 3, 60, 55, 190, 'alloy')
add('frame', 'block', 'Стандартный блок', 'Standard frame', cube, 6, 85, 110, 340)
add('frame', 'heavy', 'Тяжёлый блок', 'Heavy frame', cube, 12, 160, 180, 550)
add('frame', 'beam', 'Поперечная балка', 'Cross beam', front, 11, 155, 140, 440)
add('frame', 'brace', 'Распорка', 'Brace', [1, 1, 4], 3, 100, 100, 570)
add('armor', 'panel', 'Лёгкая панель', 'Light panel', top, 4, 110, 72, 215, 'alloy')
add('armor', 'plate', 'Стандартная панель', 'Steel plate', top, 8, 195, 135, 380)
add('armor', 'armor', 'Тяжёлая броня', 'Heavy plate', top, 17, 370, 260, 645)
add('armor', 'wedge', 'Передний клин', 'Front wedge', [6, 2, 3], 14, 300, 200, 480)
add('armor', 'side', 'Боковой щит', 'Side skirt', [1, 2, 6], 7, 180, 155, 360)
add('armor', 'roof', 'Верхний щит', 'Roof guard', [4, 1, 4], 9, 255, 190, 395)
add('armor', 'bumper', 'Амортизатор', 'Shock bumper', [6, 2, 1], 7, 165, 145, 450, 'rubber')
add(
  'wheel',
  'small',
  'Малое колесо',
  'Compact wheel',
  [1, 2, 2],
  2,
  75,
  58,
  180,
  'rubber',
  0,
  0,
  65,
  0,
  0,
  0,
  1.1,
)
add('wheel', 'wheel', 'Колесо', 'Road wheel', wheel, 4, 125, 86, 266, 'rubber', 0, 0, 55, 0, 0, 0, 1.38)
add(
  'wheel',
  'rubber',
  'Цепкое колесо',
  'Grip wheel',
  wheel,
  5,
  205,
  95,
  290,
  'rubber',
  0,
  0,
  48,
  0,
  0,
  0,
  1.72,
)
add(
  'wheel',
  'big',
  'Тяжёлое колесо',
  'Heavy wheel',
  [2, 4, 4],
  9,
  260,
  168,
  400,
  'rubber',
  0,
  0,
  33,
  0,
  0,
  0,
  1.45,
)
add('wheel', 'omni', 'Омниколесо', 'Omni wheel', wheel, 4, 280, 75, 220, 'alloy', 0, 0, 60, 0, 0, 0, 1.2)
add(
  'track',
  'track',
  'Лёгкая гусеница',
  'Light track',
  [2, 3, 6],
  13,
  450,
  130,
  410,
  'rubber',
  0,
  0,
  36,
  0,
  0,
  0,
  1.56,
)
add(
  'track',
  'crawler',
  'Тяжёлая гусеница',
  'Heavy track',
  [2, 3, 7],
  20,
  650,
  215,
  540,
  'steel',
  0,
  0,
  30,
  0,
  0,
  0,
  1.8,
)
add('motor', 'motor', 'Двигатель M-1', 'Balanced motor', cube, 7, 385, 92, 320, 'steel', 8000, 1000, 15, 4)
add(
  'motor',
  'torque',
  'Тяговый двигатель',
  'Torque motor',
  cube,
  9,
  455,
  114,
  355,
  'steel',
  9500,
  1550,
  11,
  4.5,
)
add('motor', 'speed', 'Скоростной двигатель', 'Speed motor', cube, 6, 525, 78, 245, 'alloy', 8500, 800, 22, 5)
add(
  'battery',
  'cell',
  'Компактная батарея',
  'Compact battery',
  cube,
  6,
  280,
  78,
  230,
  'alloy',
  12500,
  0,
  0,
  1,
  0,
  950000,
)
add(
  'battery',
  'power',
  'Силовая батарея',
  'Power battery',
  cube,
  10,
  500,
  104,
  320,
  'steel',
  20500,
  0,
  0,
  1.3,
  0,
  1450000,
)
add(
  'battery',
  'pack',
  'Ёмкая батарея',
  'Endurance pack',
  cube,
  14,
  585,
  125,
  380,
  'steel',
  16500,
  0,
  0,
  0.9,
  0,
  2350000,
)
add(
  'rotor',
  'horizontal',
  'Горизонтальный ротор',
  'Horizontal rotor',
  [5, 1, 5],
  16,
  780,
  136,
  420,
  'steel',
  5500,
  85,
  56,
  5,
)
add(
  'rotor',
  'vertical',
  'Вертикальный ротор',
  'Vertical disc',
  [2, 3, 3],
  12,
  760,
  120,
  380,
  'steel',
  5400,
  74,
  70,
  5,
)
add('rotor', 'drum', 'Барабан', 'Drum', [5, 3, 3], 19, 845, 157, 475, 'steel', 6100, 105, 49, 5.6)
add('rotor', 'saw', 'Пила', 'Cutting disc', [1, 3, 3], 8, 650, 80, 280, 'steel', 3900, 43, 84, 7)
add('weapon', 'hammer', 'Молот', 'Hammer', [2, 2, 4], 16, 770, 139, 360, 'steel', 6000, 440, 13, 6, 2.4)
add('weapon', 'axe', 'Топор', 'Axe', [2, 2, 4], 11, 725, 115, 340, 'steel', 4900, 345, 17, 5.5, 2.6)
add('weapon', 'flipper', 'Флиппер', 'Flipper', [5, 2, 4], 15, 830, 128, 400, 'steel', 8700, 1250, 14, 9, 1.48)
add('weapon', 'lifter', 'Подъёмник', 'Lifter', tool, 13, 700, 130, 405, 'steel', 4900, 930, 2.2, 4, 1.7)
add(
  'weapon',
  'ram',
  'Выдвижной таран',
  'Piston ram',
  tool,
  14,
  720,
  145,
  490,
  'steel',
  6800,
  7900,
  9,
  7,
  0.72,
)
add('weapon', 'claw', 'Клещи', 'Pincer', [6, 2, 4], 17, 970, 128, 394, 'steel', 5400, 950, 3.7, 5, 0.95)
add('weapon', 'arm', 'Манипулятор', 'Grapple arm', tool, 19, 1110, 118, 350, 'steel', 6500, 890, 3, 6, 1.25)
add(
  'joint',
  'turret',
  'Поворотная платформа',
  'Turntable',
  [3, 1, 3],
  8,
  430,
  106,
  320,
  'steel',
  1700,
  225,
  3,
  3,
  3.14,
)
add('joint', 'hinge', 'Шарнир', 'Hinge', [2, 1, 1], 3, 280, 76, 280, 'steel', 1250, 175, 4, 3, 1.57)
add(
  'joint',
  'piston',
  'Линейный привод',
  'Linear drive',
  [1, 1, 3],
  4,
  325,
  85,
  340,
  'steel',
  2100,
  2300,
  1.6,
  3,
  0.45,
)
add('joint', 'spring', 'Подвеска', 'Suspension', [1, 2, 1], 3, 205, 86, 305, 'steel', 0, 3300, 0, 0, 0.15)
add('thrust', 'thruster', 'Вертикальная тяга', 'Lift unit', cube, 6, 590, 96, 290, 'alloy', 3400, 490, 0, 6)
add(
  'thrust',
  'vector',
  'Векторная тяга',
  'Vector jet',
  cube,
  7,
  800,
  88,
  270,
  'alloy',
  4200,
  545,
  2,
  6.5,
  0.48,
)
add('thrust', 'booster', 'Ускоритель', 'Pulse booster', cube, 5, 565, 87, 290, 'alloy', 7600, 1850, 0, 13)
add('thrust', 'fan', 'Канальный вентилятор', 'Ducted fan', cube, 5, 495, 69, 240, 'carbon', 2500, 365, 98, 4)
add(
  'special',
  'gyro',
  'Гиростабилизатор',
  'Reaction wheel',
  cube,
  6,
  585,
  85,
  265,
  'steel',
  2400,
  165,
  180,
  4,
)
add('special', 'weight', 'Противовес', 'Ballast', cube, 21, 120, 198, 535)
add(
  'special',
  'magnet',
  'Электромагнит',
  'Electromagnet',
  cube,
  9,
  610,
  109,
  350,
  'steel',
  4600,
  1750,
  0,
  8,
  3.5,
)
add('special', 'cooler', 'Охлаждение', 'Heat sink', cube, 4, 380, 77, 240, 'alloy', 490, 3.5)
export const parts: Record<string, PartDefinition> = Object.fromEntries(
  catalog.map((item) => [item.id, item]),
)
