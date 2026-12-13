import { writeFile } from 'node:fs/promises'
import { arenas, presets, catalog } from '../src/content'
import { analyze } from '../src/workshop/graph'
import { challenges } from '../src/sim/challenges'
const lines = [
  '# OVERLOAD · состав игры',
  '',
  'Снимок данных из [каталога](src/catalog.ts), [чертежей и арен](src/content.ts) и [испытаний](src/sim/challenges.ts). Для обновления выполните `node --import tsx scripts/manifest.ts`.',
  '',
  '## Модули · ' + catalog.length,
  '',
  'Размер по осям X × Y × Z дан в метрах. Мощность батареи означает предельную отдачу, у потребителей указана паспортная нагрузка. Колёса и гусеницы получают тягу от моторов, активные механизмы используют встроенный привод и внешнюю батарею. Пассивные узлы электричества не потребляют.',
  '',
  '| № | Код | Название | Габариты | кг | Вт | CR |',
  '|---|---|---|---|---:|---:|---:|',
  ...catalog.map((d, i) =>
    [i + 1, d.id, d.ru + ' / ' + d.en, d.size.join(' × '), d.mass, d.power, d.price].join(' | '),
  ),
  '',
  '## Заводские чертежи · ' + presets.length,
  '',
  '| ID | Название | Деталей | кг | Батарея, кДж | Стоимость, CR |',
  '|---|---|---:|---:|---:|---:|',
  ...presets.map((b) => {
    const a = analyze(b)
    return [b.id, b.name, b.parts.length, a.mass, a.capacity / 1000, a.cost].join(' | ')
  }),
  '',
  '## Арены · ' + (arenas.length - 1) + ' и отдельный полигон 00',
  '',
  '| № | Среда | Вариант | Особенность |',
  '|---|---|---|---|',
  ...arenas.map((a) => [a.id, a.name, a.variant, a.ru].join(' | ')),
  '',
  '## Инженерные задания · ' + challenges.length,
  '',
  'Задания 1–12 относятся к основной серии, 13–18 к дополнительной.',
  '',
  '| № | Название | Базовый робот | Условие |',
  '|---|---|---|---|',
  ...challenges.map((c) => [c.id, c.ru, presets[c.preset].name, c.goal[0]].join(' | ')),
  '',
]
await writeFile(
  'CONTENT_MANIFEST.md',
  lines.map((l) => (l.includes(' | ') && !l.startsWith('|') ? '| ' + l + ' |' : l)).join('\n'),
)
