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
import { counts, fullStock } from './economy'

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
  const { t, lang, profile, tab, bp } = useBay()
  const installed = counts(bp)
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
          const used = installed[d.id] ?? 0
          const stock = profile.demo ? '∞' : n ? '×' + n : d.price + ' CR'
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
              <small className="ovw-supply">
                {shop ? d.price + ' CR' : stock}
                {shop && !!n && !profile.demo && <span>×{n}</span>}
                {inventory && used > 0 && (
                  <span>
                    {lang === 'ru' ? 'В сборке' : 'Fitted'} {used}
                  </span>
                )}
              </small>
            </button>
          )
        })}
        {!list.length && (
          <>
            <p>{t('empty')}</p>
            <button
              type="button"
              onClick={() => {
                setQ('')
                setFilter('')
                setAvailable(false)
              }}
            >
              {lang === 'ru' ? 'Сбросить фильтры' : 'Clear filters'}
            </button>
          </>
        )}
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
    [ru ? 'Корпус' : 'Shell', (d) => d.hp + ' HP'],
    [ru ? 'Крепление' : 'Mount', (d) => String(d.strength)],
    [t('power'), (d) => (d.power ? (d.cat === 'battery' ? '+' : '−') + d.power / 1000 + ' ' + t('kw') : '—')],
    [t('charge'), (d) => (d.capacity ? d.capacity / 1000 + ' ' + t('kj') : '—')],
    [ru ? 'Сцепление' : 'Grip', (d) => (d.cat === 'wheel' || d.cat === 'track' ? String(d.grip) : '—')],
    [ru ? 'Предел привода' : 'Drive limit', (d) => (d.cat === 'motor' ? d.speed + ' ' + t('ms') : '—')],
    [
      ru ? 'Усилие' : 'Output',
      (d) =>
        d.force
          ? d.id === 'cooler'
            ? d.force + ' °C/s'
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
    [ru ? 'Нагрев' : 'Heat', (d) => (d.heat ? d.heat + ' °C/s' : '—')],
    [t('price'), (d) => d.price + ' CR'],
  ]
  return (
    <>
      <p className="ovw-dims">
        {item.size.join(' × ')} {t('m')}
      </p>
      {compare && (
        <div className="ovw-compare-title">
          <Miniature item={compare} />
          <span>
            {t('pinned')}
            <b>{compare[lang]}</b>
          </span>
        </div>
      )}
      <dl className="ovw-data ovw-specs">
        {rows.map(([label, format]) =>
          format(item) === '—' && (!compare || format(compare) === '—') ? null : (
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
  if (d.cat === 'core')
    return ru
      ? 'Центр управления. В сборке нужно ровно одно ядро.'
      : 'Control hub. Each build needs exactly one core.'
  if (d.cat === 'frame')
    return ru
      ? 'Несущая деталь. Крепите модули к её граням.'
      : 'Structural member. Mount modules on its faces.'
  if (d.cat === 'armor')
    return ru ? 'Закрывает уязвимые модули от прямых ударов.' : 'Shields exposed modules from direct contact.'
  if (d.cat === 'rotor')
    return ru
      ? 'Вращающийся узел. Нужны питание и свободный ход.'
      : 'Spinning module. Needs battery power and clearance.'
  if (d.cat === 'weapon')
    return ru
      ? 'Встроенный привод. Оставьте место для хода механизма.'
      : 'Integrated actuator. Leave space for its travel.'
  if (d.cat === 'joint')
    return ru ? 'Подвижное соединение между частями рамы.' : 'Moving connection between frame sections.'
  if (d.cat === 'thrust')
    return d.id === 'booster'
      ? ru
        ? 'Даёт тягу вдоль местной оси −Z.'
        : 'Produces thrust along local −Z.'
      : ru
        ? 'Подъёмная тяга зависит от ориентации.'
        : 'Lift depends on mounting orientation.'
  if (d.id === 'weight')
    return ru ? 'Смещает центр масс в сторону установки.' : 'Shifts the center of mass toward the mount.'
  if (d.id === 'magnet')
    return ru ? 'Притягивает магнитные детали в пределах действия.' : 'Attracts magnetic parts in range.'
  if (d.id === 'gyro')
    return ru ? 'Управляет вращением корпуса за счёт маховика.' : 'Controls body rotation using a flywheel.'
  if (d.id === 'cooler')
    return ru ? 'Отводит тепло от нагретых модулей.' : 'Dissipates heat from warm modules.'
  return ru ? 'Монтаж на грань.' : 'Face mount.'
}
