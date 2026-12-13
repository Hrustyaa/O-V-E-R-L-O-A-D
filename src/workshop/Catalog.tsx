import { useState, type PointerEvent } from 'react'
import {
  BatteryCharging,
  Blocks,
  Box,
  Cog,
  Disc3,
  Fan,
  Gauge,
  Hammer,
  Magnet,
  Microchip,
  Search,
  Shield,
  SlidersHorizontal,
  Tractor,
} from 'lucide-react'
import { catalog } from '../content'
import type { Category, PartDefinition } from '../shared'
import { useBay } from './context'
import { fullStock } from './economy'

const categories: Record<Category, [string, string, typeof Box]> = {
  core: ['Управление', 'Control', Microchip],
  frame: ['Рама', 'Frame', Blocks],
  armor: ['Защита', 'Armor', Shield],
  wheel: ['Колёса', 'Wheels', Disc3],
  track: ['Гусеницы', 'Tracks', Tractor],
  motor: ['Двигатели', 'Motors', Gauge],
  battery: ['Батареи', 'Batteries', BatteryCharging],
  rotor: ['Роторы', 'Rotors', Cog],
  weapon: ['Механизмы', 'Actuators', Hammer],
  joint: ['Соединения', 'Joints', SlidersHorizontal],
  thrust: ['Тяга', 'Flight', Fan],
  special: ['Спецмодули', 'Special', Magnet],
}
export function typeLabel(cat: Category, ru: boolean) {
  return categories[cat][ru ? 0 : 1]
}
export function IconFor({ cat }: { cat: Category }) {
  const Icon = categories[cat][2]
  return <Icon size={20} strokeWidth={1.6} />
}
const indexById = new Map(catalog.map((d, i) => [d.id, i]))
export function Miniature({ item }: { item: PartDefinition }) {
  const i = indexById.get(item.id) ?? 0
  return (
    <span
      aria-hidden="true"
      className="ovw-thumb"
      style={{ backgroundPosition: (100 * (i % 10)) / 9 + '% ' + 25 * Math.floor(i / 10) + '%' }}
    />
  )
}
type Props = {
  active?: string
  pick: (d: PartDefinition) => void
  drag?: (d: PartDefinition, e: PointerEvent<HTMLButtonElement>) => void
}
export function Catalog({ active, pick, drag }: Props) {
  const { t, lang, profile, tab } = useBay()
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState(''),
    [available, setAvailable] = useState(false)
  const inventory = tab === 'inventory',
    shop = tab === 'shop'
  const list = catalog.filter(
    (d) =>
      (!filter || d.cat === filter) &&
      [d.ru, d.en, d.id].some((name) => name.toLowerCase().includes(q.trim().toLowerCase())) &&
      (!inventory || fullStock(profile, d.id) > 0) &&
      (!available || profile.demo || (shop ? d.price <= profile.credits : fullStock(profile, d.id) > 0)),
  )
  return (
    <aside className="ovw-left ovw-panel ovw-catalog">
      <h3>
        {t(tab === 'editor' ? 'parts' : tab)}
        <em>
          {list.length} / {catalog.length}
        </em>
      </h3>
      <div className="ovw-search">
        <Search size={17} />
        <input type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="ovw-row">
        <select aria-label={t('parts')} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">{t('all')}</option>
          {(Object.keys(categories) as Category[]).map((c) => (
            <option key={c} value={c}>
              {typeLabel(c, lang === 'ru')}
            </option>
          ))}
        </select>
        {!profile.demo && !inventory && (
          <button aria-pressed={available} onClick={() => setAvailable(!available)}>
            {t(shop ? 'affordable' : 'owned')}
          </button>
        )}
      </div>
      <div className="ovw-list">
        {list.map((d) => {
          const n = fullStock(profile, d.id)
          return (
            <button
              key={d.id}
              className={n ? '' : 'ovw-unowned'}
              aria-pressed={d.id === active}
              onClick={() => pick(d)}
              onPointerDown={drag ? (e) => drag(d, e) : undefined}
            >
              <Miniature item={d} />
              <span>
                {d[lang]}
                <small>
                  {d.mass} {t('kg')} · {typeLabel(d.cat, lang === 'ru')}
                </small>
              </span>
              <small>{shop ? d.price + ' CR' : profile.demo ? '∞' : n ? '×' + n : d.price + ' CR'}</small>
            </button>
          )
        })}
        {!list.length && <p>{t('empty')}</p>}
      </div>
    </aside>
  )
}

const materials: Record<string, [string, string]> = {
  alloy: ['Сплав', 'Alloy'],
  rubber: ['Резина', 'Rubber'],
  steel: ['Сталь', 'Steel'],
  carbon: ['Карбон', 'Carbon'],
}
export function PartSpecs({ item, compare }: { item: PartDefinition; compare?: PartDefinition }) {
  const { t, lang } = useBay()
  const ru = lang === 'ru'
  const rows: [string, (d: PartDefinition) => string][] = [
    [t('mass'), (d) => d.mass + ' ' + t('kg')],
    [ru ? 'Материал' : 'Material', (d) => materials[d.material]?.[ru ? 0 : 1] ?? d.material],
    [ru ? 'Корпус' : 'Shell', (d) => String(d.hp)],
    [ru ? 'Крепление' : 'Mount', (d) => String(d.strength)],
    [t('power'), (d) => (d.power ? (d.cat === 'battery' ? '+' : '−') + d.power / 1000 + ' ' + t('kw') : '—')],
    [t('charge'), (d) => (d.capacity ? d.capacity / 1000 + ' ' + t('kj') : '—')],
    [
      ru ? 'Усилие' : 'Output',
      (d) =>
        d.force
          ? d.id === 'cooler'
            ? d.force + ' °/s'
            : d.force +
              ' ' +
              t('n') +
              ((['rotor', 'weapon', 'joint'].includes(d.cat) &&
                !['ram', 'spring', 'piston'].includes(d.id)) ||
              d.id === 'gyro'
                ? '·' + t('m')
                : '')
          : '—',
    ],
    [ru ? 'Нагрев' : 'Heat', (d) => (d.heat ? d.heat + ' °/s' : '—')],
    [t('price'), (d) => d.price + ' CR'],
  ]
  return (
    <>
      <p className="ovw-dims">
        {item.size.join(' × ')} {t('m')}
      </p>
      {compare && (
        <h5>
          {t('pinned')} / {compare[lang]}
        </h5>
      )}
      <dl className="ovw-data">
        {rows.map(([label, format]) =>
          format(item) === '—' && !compare ? null : (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{format(item)}</dd>
              {compare && <dd className="ovw-pinned">{format(compare)}</dd>}
            </div>
          ),
        )}
      </dl>
      <p className="ovw-note">{requirement(item, ru)}</p>
    </>
  )
}

export function requirement(d: PartDefinition, ru: boolean) {
  if (d.cat === 'battery') return ru ? 'Питает всю связанную сборку.' : 'Feeds every connected module.'
  if (d.cat === 'wheel' || d.cat === 'track')
    return ru
      ? 'Боковой монтаж на ось. Нужны мотор и батарея.'
      : 'Side axle mount. Requires motor and battery.'
  if (d.cat === 'motor')
    return ru ? 'Общий привод ходовой. Требует батарею.' : 'Shared drive motor. Requires battery.'
  if (d.power > 0) return ru ? 'Привод встроен. Требует батарею.' : 'Integrated drive. Requires battery.'
  return ru ? 'Пассивный модуль. Монтаж на грань.' : 'Passive module. Face mount.'
}
