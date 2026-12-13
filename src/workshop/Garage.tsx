import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Layers, ShoppingCart, Wrench } from 'lucide-react'
import { parts, presets } from '../content'
import { useBay } from './context'
import { basic, battleBlueprint, cost, missing, purchase, repairCost, service } from './economy'
import { uid } from './ledger'
import { Changes, Stats } from './Stats'
import type { RobotBlueprint } from '../shared'
import { takeReview } from '../ui/review'
import { validate } from './graph'

export function Garage({
  vision,
  xray,
  reference,
}: {
  vision: boolean
  xray: boolean
  reference: RobotBlueprint
}) {
  const { bp, profile, lang, stage, t, go, edit, run, onSound } = useBay()
  const [review, setReview] = useState<ReturnType<typeof takeReview>>()
  const [focus, setFocus] = useState('')
  useEffect(() => {
    const value = takeReview(bp)
    if (value) {
      setReview(value)
      setFocus(value.part)
    }
  }, [bp])
  const before = useMemo(() => battleBlueprint(profile, reference), [profile, reference])
  const [working, setWorking] = useState(false)
  const live = useMemo(() => battleBlueprint(profile, bp), [bp, profile])
  const damaged = live.parts.filter((p) => p.wear)
  const order = missing(profile, bp),
    price = cost(order)
  const servicing = price > 0 || damaged.length > 0
  const valid = validate(bp, profile.demo).length === 0
  const compare = bp !== reference
  useEffect(() => {
    stage.garage(live, {
      selected: [focus],
      autoRotate: false,
      centerX: servicing || compare ? 0.5 : 0.58,
      vision,
      xray,
    })
  }, [stage, live, focus, vision, xray, servicing, compare])
  const factory = presets.findIndex((item) => item.id === bp.id)
  function cycle(sign: number) {
    setReview(undefined)
    setFocus('')
    edit(presets[((factory < 0 ? 0 : factory) + presets.length + sign) % presets.length])
  }
  async function action(part?: string, replace = false, buy = false) {
    if (working) return
    setWorking(true)
    const key = uid()
    const success = await run(
      (p) => {
        if (buy) purchase(p, missing(p, bp), key)
        else service(p, key, part, replace)
      },
      buy ? 'bought' : 'done',
    )
    if (success) {
      onSound?.('buy')
      if (!buy && (!part || focus === part)) setFocus('')
      if (!buy && (!part || review?.part === part)) setReview(undefined)
    }
    setWorking(false)
  }
  return (
    <>
      <aside className="ovw-left ovw-summary">
        <h3>{t('garage')}</h3>
        <h5>
          {t('current')}
          <em>
            {t('details')} · {String(bp.parts.length).padStart(2, '0')}
          </em>
        </h5>
        <h1>{bp.name}</h1>
        <div className="ovw-row">
          <button
            title="−1"
            aria-label={lang === 'ru' ? 'Предыдущая модель' : 'Previous machine'}
            onClick={() => cycle(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => go('library')}>
            <Layers size={15} />
            {t('library')}
          </button>
          <button
            title="+1"
            aria-label={lang === 'ru' ? 'Следующая модель' : 'Next machine'}
            onClick={() => cycle(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <Stats robot={live} expanded={vision} />
      </aside>
      {(servicing || compare) && (
        <aside className={'ovw-right ' + (servicing ? 'ovw-panel' : 'ovw-adjusted')}>
          {compare && <Changes from={before} to={live} />}
          {review && damaged.some((d) => d.id === review.part) && (
            <div className="ovw-review">
              <h5>
                {lang === 'ru' ? 'Последний бой' : 'Last fight'} · {review.part}
              </h5>
              <p>{review.note}</p>
            </div>
          )}
          {price > 0 && (
            <>
              <h3>{t('needed')}</h3>
              <dl className="ovw-data">
                {Object.entries(order).map(([key, n]) => (
                  <div key={key}>
                    <dt>
                      {parts[key][lang]} × {n}
                    </dt>
                    <dd>{n * parts[key].price} CR</dd>
                  </div>
                ))}
              </dl>
              <button
                className="ovw-action ovw-wide"
                disabled={working || price > profile.credits}
                onClick={() => action(undefined, false, true)}
              >
                <ShoppingCart size={16} />
                {t('buyMissing')} · {price} CR
              </button>
              {price > profile.credits && <p className="ovw-alert">{t('credits')}</p>}
            </>
          )}
          {damaged.length > 0 && (
            <>
              <h3>
                {t('damaged')} / {damaged.length}
              </h3>
              <button className="ovw-wide ovw-action" disabled={working} onClick={() => action()}>
                <Wrench size={16} />
                {t('repairAll')} · {basic(bp) ? t('repairFree') : repairCost(profile, bp) + ' CR'}
              </button>
              <div className="ovw-repairs">
                {damaged.map((p) => (
                  <div key={p.id}>
                    <button onClick={() => setFocus(p.id)} aria-pressed={focus === p.id}>
                      <span>
                        {parts[p.type][lang]}
                        <small>{p.id}</small>
                      </span>
                      <small>
                        {p.wear!.detached
                          ? t('lost')
                          : Math.round(100 * Math.min(p.wear!.hp, p.wear!.function)) + '%'}
                      </small>
                    </button>
                    <div className="ovw-row">
                      <button disabled={working} onClick={() => action(p.id)}>
                        <Check size={14} />
                        {t('repair')} · {repairCost(profile, bp, p.id)}
                      </button>
                      <button disabled={working} onClick={() => action(p.id, true)} title={t('replace')}>
                        <ArrowLeftRight size={14} />
                        {t('replace')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </aside>
      )}
      {!servicing && (
        <div className={'ovw-ready' + (!valid ? ' incomplete' : '')}>
          <span />
          {valid ? t('pristine') : lang === 'ru' ? 'Проверьте сборку' : 'Check build'}
        </div>
      )}
      <div className="ovw-hint">
        {lang === 'ru' ? 'ЛКМ — обзор · ПКМ — сдвиг · Колесо — масштаб' : 'LMB orbit · RMB pan · Wheel zoom'}
      </div>
    </>
  )
}
