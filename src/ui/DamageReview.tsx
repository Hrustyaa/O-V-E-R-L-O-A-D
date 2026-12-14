import { useLayoutEffect, useRef, useState } from 'react'
import { captureInspection } from './inspectionCanvas'
import { inspectionAngle, inspectionGain } from '../render/inspection'
import { parts } from '../catalog'
import { useGame, useText } from './Common'
import { reading as pct, damagedLink, damageView, type DamagePair } from './damageData'

const colors = {
  shell: '#ffab30',
  critical: '#ff4433',
  link: '#28d3ff',
  failed: '#fd63af',
  detached: '#a9afc3',
}
const labels = {
  shell: ['Оболочка', 'Shell'],
  critical: ['Критично', 'Critical'],
  link: ['Крепление', 'Mount'],
  failed: ['Отказ', 'Failure'],
  detached: ['Отрыв', 'Detached'],
} as const

const keys = ['before', 'after'] as const
type Side = (typeof keys)[number]
type Mode = Side | 'pair'

export function DamageReview({ pair, id, reset }: { pair: DamagePair; id?: string; reset: () => void }) {
  const g = useGame(),
    t = useText()
  const [mode, setMode] = useState<Mode>('pair')
  const left = useRef<HTMLCanvasElement>(null),
    right = useRef<HTMLCanvasElement>(null)
  const spec = pair.after.model.parts.find((p) => p.id === id)
  const link = id ? damagedLink(pair, id) : undefined
  const button = (key: Mode, label: string, aria?: string) => (
    <button
      className={'btn ' + (mode === key ? 'hot' : '')}
      aria-label={aria}
      aria-pressed={mode === key}
      onClick={() => setMode(key)}
    >
      {label}
    </button>
  )
  useLayoutEffect(() => {
    const angle = inspectionAngle(spec)
    let contact: ReturnType<typeof g.stage.inspectionPoint>
    const inspect = (key: Side, target?: HTMLCanvasElement | null) => {
      const view = pair[key]
      const { model, hidden } = damageView(view, id)
      g.stage.garage(model, {
        hidden,
        inspection: { frame: view.frame, angle },
        reset: !!target,
        centerX: target ? 0.5 : 0.68,
        catalog: true,
      })
      if (!target) return
      // Reuse Stage's real rig and lights. Copy each rendered view once, without
      // preserving WebGL buffers or introducing extra WebGL contexts.
      g.stage.draw(null, { quality: g.options.quality, paused: true })
      if (key === 'before' && angle) contact = g.stage.inspectionPoint(angle.hit)
      const mount = link && view.model.connections.find((l) => l.id === link.id)
      captureInspection(g.stage, target, contact, mount)
    }
    if (mode === 'pair') {
      inspect('before', left.current)
      inspect('after', right.current)
    } else inspect(mode)
  }, [g, pair, mode, id])

  return (
    <section className="insight diagnostics" data-view={mode}>
      <header>
        <strong>{spec ? spec.id + ' · ' + parts[spec.type][g.options.lang] : pair.after.model.name}</strong>
        <div className="actions">
          {button('pair', t('Сравнить', 'Compare'))}
          {button(
            'before',
            pair.before.tick ? t('Начало записи', 'First key') : t('До боя', 'Before'),
            t('До удара', 'Original'),
          )}
          {button('after', t('После боя', 'After'), t('После удара', 'Damaged'))}
          {id && (
            <button className="btn" onClick={reset}>
              {t('Вся машина', 'Full robot')}
            </button>
          )}
        </div>
      </header>
      <div className="damage-views">
        {keys.map((key) => {
          const view = pair[key]
          const item = id && view.readings.get(id)
          const state = item ? item.state : undefined
          const issue = item ? item.issue : undefined
          const caption =
            key === 'before'
              ? view.tick
                ? t('Начало записи', 'First key')
                : t('До боя', 'Before')
              : t('После боя', 'After')
          return (
            <article key={key} data-side={key}>
              <h3>
                {caption}
                <span>
                  {(view.tick / 60).toFixed(2)} {t('с', 's')}
                </span>
              </h3>
              {mode === 'pair' && <canvas ref={key === 'before' ? left : right} aria-label={caption} />}
              {id ? (
                <div className="damage-readings">
                  <strong style={{ color: issue ? colors[issue] : '#9ce9c3' }}>
                    {!state
                      ? t('Нет замера', 'No reading')
                      : issue === 'detached'
                        ? t('Отдельно · обломок', 'Loose debris')
                        : issue
                          ? t(labels[issue][0], labels[issue][1])
                          : t('Исправно', 'Intact')}
                  </strong>
                  <span>
                    {t('Оболочка', 'Shell')}
                    <b>{pct(state?.hp)}</b>
                  </span>
                  <span>
                    {t('Слабое звено', 'Weakest link')} {link?.id}
                    <b>{pct(link?.[key])}</b>
                  </span>
                  <span>
                    {t('Функция', 'Function')}
                    <b>
                      {state?.detached
                        ? t('Отключено', 'Offline')
                        : state?.function === 0
                          ? t('Отказ · 0%', 'Failed · 0%')
                          : pct(state?.function)}
                    </b>
                  </span>
                  <span>
                    {t('Вмятина · макс.', 'Max dent')}
                    <b>
                      {state
                        ? (Math.max(0, ...state.dents.map((d) => d.depth)) * 1000).toFixed(1) + ' mm'
                        : '—'}
                    </b>
                  </span>
                </div>
              ) : (
                <div className="damage-readings">
                  <span>
                    {t('Масса', 'Mass')}
                    <b>{view.mass.toFixed(1)} kg</b>
                  </span>
                  <span>
                    {t('На корпусе', 'Attached')}
                    <b>
                      {view.model.parts.length - view.hidden.length} / {view.model.parts.length}
                    </b>
                  </span>
                  <span>
                    {t('Обрывы связей', 'Broken links')}
                    <b>
                      {view.model.connections.length
                        ? view.model.connections.filter((l) => !l.health).length
                        : '—'}
                    </b>
                  </span>
                </div>
              )}
            </article>
          )
        })}
      </div>
      <footer>
        {mode !== 'pair' &&
          t('Потяните для поворота · колесо для масштаба', 'Drag to orbit · scroll to zoom')}
        {spec?.wear?.dents.length ? (
          <span>
            {t('Усиление формы до', 'Visual gain up to')} ×{inspectionGain(parts[spec.type].material)}
            {t(' · мм по записи', ' · recorded mm')}
          </span>
        ) : !spec ? (
          <span>
            {t(
              'Рельеф усилен визуально · обломки показаны отдельно',
              'Enhanced relief · debris shown separately',
            )}
          </span>
        ) : (
          <span>{t('Нет записанных вмятин', 'No dents recorded')}</span>
        )}
      </footer>
    </section>
  )
}
