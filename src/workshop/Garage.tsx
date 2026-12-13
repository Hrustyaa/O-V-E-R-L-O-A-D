import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Layers, ShoppingCart, Wrench } from 'lucide-react'
import { parts, presets } from '../content'
import { useBay } from './context'
import { basic, battleBlueprint, cost, missing, purchase, repairCost, service } from './economy'
import { uid } from './ledger'
import { Stats } from './Stats'

export function Garage({ vision, xray }: { vision: boolean; xray: boolean }) {
  const { bp, profile, lang, stage, t, go, edit, run, onSound } = useBay()
  const [focus, setFocus] = useState('')
  const [working, setWorking] = useState(false)
  const live = useMemo(() => battleBlueprint(profile, bp), [bp, profile])
  const damaged = live.parts.filter((p) => p.wear)
  const order = missing(profile, bp),
    price = cost(order)
  useEffect(() => {
    stage.garage(live, { selected: [focus], autoRotate: false, vision, xray })
  }, [stage, live, focus, vision, xray])
  const factory = presets.findIndex((item) => item.id === bp.id)
  function cycle(sign: number) {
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
    if (success) onSound?.('buy')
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
          <button title="−1" onClick={() => cycle(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => go('library')}>
            <Layers size={15} />
            {t('library')}
          </button>
          <button title="+1" onClick={() => cycle(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <Stats robot={live} expanded={vision} />
      </aside>
      {(price > 0 || damaged.length > 0) && (
        <aside className="ovw-right ovw-panel">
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
                disabled={working}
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
                      {parts[p.type][lang]}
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
      {!price && !damaged.length && (
        <div className="ovw-ready">
          <span />
          {t('pristine')}
        </div>
      )}
      <div className="ovw-hint">
        {lang === 'ru' ? 'ЛКМ — обзор · ПКМ — сдвиг · Колесо — масштаб' : 'LMB orbit · RMB pan · Wheel zoom'}
      </div>
    </>
  )
}
