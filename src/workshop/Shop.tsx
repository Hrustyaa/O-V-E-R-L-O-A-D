import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Minus,
  PackageOpen,
  Plus,
  ShoppingCart,
  Wrench,
} from 'lucide-react'
import { catalog, parts } from '../content'
import type { PartDefinition, RobotBlueprint } from '../shared'
import { useBay } from './context'
import { Catalog, IconFor, Miniature, PartSpecs, typeLabel } from './Catalog'
import { counts, fullStock, openCase, pools, purchase, repairStock, serviceCost } from './economy'
import { uid } from './ledger'
import { swatch } from './swatches'

function display(item: PartDefinition): RobotBlueprint {
  return {
    version: 1,
    id: 'display',
    name: item.en,
    color: swatch(item),
    parts: [{ id: item.id, type: item.id, p: [0, 0, 0], rot: [0, 0, 0] }],
    connections: [],
  }
}
export function Shop({ inventory }: { inventory: boolean }) {
  const { profile, bp, stage, lang, t, run, onSound, go, partType } = useBay()
  const ru = lang === 'ru'
  const [item, setItem] = useState(() => {
    const selected = parts[partType || bp.parts.at(-1)?.type || 'power']
    return inventory && !fullStock(profile, selected.id)
      ? (catalog.find((d) => fullStock(profile, d.id)) ?? selected)
      : selected
  })
  const [pinned, pin] = useState<PartDefinition>()
  const [quantity, setQuantity] = useState(1),
    [working, setWorking] = useState(false)
  const lock = useRef(false)
  const price = quantity * item.price
  const owned = fullStock(profile, item.id)
  const used = counts(bp)[item.id] ?? 0
  const similar = catalog.filter((d) => d.cat === item.cat && d !== item)
  const damaged = Object.entries(profile.damage).filter(([slot]) => slot.startsWith(item.id + ':'))
  useEffect(() => {
    stage.garage(display(item), { catalog: true, autoRotate: false, reset: true })
  }, [stage, item])
  async function buy(slot?: string) {
    if (lock.current) return
    lock.current = true
    setWorking(true)
    const key = uid()
    const success = await run(
      (p) => {
        if (slot) repairStock(p, key, slot)
        else purchase(p, { [item.id]: quantity }, key)
      },
      slot ? 'done' : 'bought',
    )
    if (success) onSound?.('buy')
    setWorking(false)
    lock.current = false
  }
  return (
    <>
      <Catalog
        active={item.id}
        pick={(d) => {
          if (pinned && pinned.cat !== d.cat) pin(undefined)
          else if (pinned === d) pin(item)
          setItem(d)
          setQuantity(1)
        }}
      />
      <aside className="ovw-right ovw-panel ovw-detail">
        <div className="ovw-spec-scroll" key={item.id}>
          <h5>
            <IconFor cat={item.cat} />
            {typeLabel(item.cat, lang === 'ru')}
            <em>
              {t('stock')} · {profile.demo ? '∞' : owned}
            </em>
          </h5>
          <h2>{item[lang]}</h2>
          <div className="ovw-choice">
            <ArrowLeftRight size={16} />
            <select
              aria-label={t('compare')}
              value={pinned?.id ?? ''}
              onChange={(e) => pin(parts[e.target.value])}
            >
              <option value="">
                {pinned ? (ru ? 'Убрать сравнение' : 'Clear comparison') : t('compare') + '…'}
              </option>
              {similar.map((d) => (
                <option key={d.id} value={d.id}>
                  {d[lang]}
                </option>
              ))}
            </select>
          </div>
          <PartSpecs item={item} compare={pinned} />
          {!profile.demo && (
            <div className="ovw-stock">
              <span>
                {ru ? 'В сборке' : 'Fitted'} ×{used}
              </span>
              <span>
                {t('damaged')} ×{damaged.length}
              </span>
            </div>
          )}
          {inventory &&
            !profile.demo &&
            damaged.map(([slot, wear]) => (
              <button key={slot} className="ovw-wide" disabled={working} onClick={() => buy(slot)}>
                <Wrench size={16} />
                {t('repair')} #{slot.split(':')[1]} · {serviceCost(item.id, wear)} CR
              </button>
            ))}
        </div>
        <div className="ovw-checkout">
          <button
            className={'ovw-wide' + (profile.demo ? ' ovw-action' : '')}
            onClick={() => go('editor', item.id)}
          >
            {ru ? 'Примерить' : 'Preview fit'}
            <ChevronRight size={17} />
          </button>
          {!profile.demo && (
            <>
              <div className="ovw-row ovw-quantity">
                <span>{t('quantity')}</span>
                <button
                  aria-label={ru ? 'Уменьшить количество' : 'Decrease quantity'}
                  onClick={() => setQuantity((n) => Math.max(1, n - 1))}
                  disabled={quantity === 1}
                >
                  <Minus size={16} />
                </button>
                <input
                  type="number"
                  min="1"
                  max="96"
                  aria-label={t('quantity')}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.min(96, Math.max(1, Math.floor(+e.target.value))))}
                />
                <button
                  aria-label={ru ? 'Увеличить количество' : 'Increase quantity'}
                  onClick={() => setQuantity((n) => Math.min(96, n + 1))}
                  disabled={quantity === 96}
                >
                  <Plus size={16} />
                </button>
              </div>
              <button
                className="ovw-wide ovw-action"
                disabled={working || price > profile.credits}
                onClick={() => buy()}
              >
                <ShoppingCart size={17} />
                {t('buy')} · {price} CR
              </button>
              {price > profile.credits && <p className="ovw-alert">{t('credits')}</p>}
            </>
          )}
        </div>
      </aside>
      <div className="ovw-hint">{ru ? 'ЛКМ — обзор · Колесо — масштаб' : 'LMB orbit · Wheel zoom'}</div>
    </>
  )
}

function caseDisplay(index: number): RobotBlueprint {
  const color = ['#ff5b16', '#5be0f4', '#f4b64a'][index]
  return {
    version: 1,
    id: 'box',
    name: 'Freight',
    color,
    connections: [],
    parts: [
      { id: 'pack', type: 'beam', p: [0, 0, 0], rot: [0, 0, 0], color: '#4f565b' },
      { id: 'top', type: 'armor', p: [0, 0.375, 0], rot: [0, 0, 0], decal: 'overload' },
      { id: 'base', type: 'plate', p: [0, -0.375, 0], rot: [0, 0, 0], decal: 'stripe' },
      { id: 'front', type: 'bumper', p: [0, 0, -0.375], rot: [0, 0, 0], decal: 'danger' },
      { id: 'back', type: 'bumper', p: [0, 0, 0.375], rot: [0, 0, 0], decal: 'danger' },
    ],
  }
}

export function Cases() {
  const { profile, t, lang, stage, run, onSound, go, flashes = true } = useBay()
  const [index, setIndex] = useState(0),
    [opening, setOpening] = useState(false)
  const [reward, setReward] = useState<{ item: PartDefinition; duplicate: boolean }>()
  const lock = useRef(false),
    timeout = useRef<number>(0)
  const group = pools[index]
  const price = profile.freeCases ? 0 : group.price
  useEffect(() => {
    const model = reward && !opening ? display(reward.item) : caseDisplay(index)
    stage.garage(model, { autoRotate: true, reset: !opening, catalog: model.id === 'display' })
    if (!opening) return
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / 1450))
      stage.garage(model, { autoRotate: true, opening: progress })
      if (progress < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [stage, index, reward, opening])
  useEffect(() => () => clearTimeout(timeout.current), [])
  function reveal() {
    clearTimeout(timeout.current)
    setOpening(false)
    onSound?.('reward')
  }
  async function open() {
    if (lock.current) return
    lock.current = true
    const key = uid()
    let item: PartDefinition | undefined,
      duplicate = false
    const success = await run((p) => {
      const receipt = openCase(p, index, key)
      item = parts[receipt.item!]
      duplicate = p.inventory[item.id] > 1
    })
    if (success && item) {
      setReward({ item, duplicate })
      onSound?.('open')
      setOpening(true)
      timeout.current = window.setTimeout(
        reveal,
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 1450,
      )
    } else lock.current = false
  }
  return (
    <>
      <aside className="ovw-left ovw-summary">
        <h5>{t('cases')}</h5>
        <h1>{group[lang]}</h1>
        <div className="ovw-list">
          {pools.map((pool, i) => (
            <button key={i} disabled={!!reward} aria-pressed={index === i} onClick={() => setIndex(i)}>
              <PackageOpen size={19} />
              {pool[lang]}
              <small>{pool.price} CR</small>
            </button>
          ))}
        </div>
        <p className="ovw-note">
          {lang === 'ru'
            ? 'Первый контейнер бесплатно. Ещё один каждые три боя. Повторные детали остаются на складе.'
            : 'First crate free. Another every three matches. Duplicates stay in your inventory.'}
        </p>
      </aside>
      <aside className="ovw-right ovw-panel">
        <h3>{t('odds')}</h3>
        <dl className="ovw-data">
          {group.items.map((type) => (
            <div key={type}>
              <dt>
                <Miniature item={parts[type]} />
                {parts[type][lang]}
              </dt>
              <dd>{100 / group.items.length}%</dd>
            </div>
          ))}
        </dl>
        {profile.demo ? (
          <p>
            {t('career')} · {t('cases')}
          </p>
        ) : !reward ? (
          <button disabled={profile.credits < price} className="ovw-wide ovw-action" onClick={open}>
            <PackageOpen size={18} />
            {t('open')} · {price ? price + ' CR' : t('free')}
          </button>
        ) : opening ? (
          <button className="ovw-wide" onClick={reveal}>
            {t('skip')}
          </button>
        ) : (
          <>
            <button
              className="ovw-wide ovw-action"
              onClick={() => {
                lock.current = false
                setReward(undefined)
              }}
            >
              <Check size={18} />
              {t('done')}
            </button>
            <button className="ovw-wide" onClick={() => go('inventory')}>
              {t('inventory')}
            </button>
          </>
        )}
        {!profile.demo && profile.credits < price && !reward && <p className="ovw-alert">{t('credits')}</p>}
      </aside>
      {opening && flashes && (
        <div className="ovw-burst">
          {Array.from({ length: 46 }, (_, i) => (
            <i
              key={i}
              style={
                {
                  '--dir': -169 + ((i * 151) % 156) + 'deg',
                  '--dist': 9 + ((i * 31) % 23) + 'vmin',
                  animationDelay: 0.36 + (i % 13) / 33 + 's',
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
      {reward && !opening && (
        <div className="ovw-drop">
          <h5>{t('drop')} +1</h5>
          <h1>{reward.item[lang]}</h1>
          {reward.duplicate && <p>{t('duplicatePart')}</p>}
        </div>
      )}
    </>
  )
}
