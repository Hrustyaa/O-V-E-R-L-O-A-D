import { AlertTriangle } from 'lucide-react'
import { useMemo } from 'react'
import type { RobotBlueprint } from '../shared'
import { staticBalance } from '../vision'
import { analyze, validate } from './graph'
import { useBay } from './context'

const fmt = (n: number) => Math.round(n * 100) / 100
const delta = (n: number) => (fmt(n) > 0 ? '+' : '') + fmt(n)
type Readings = ReturnType<typeof analyze>

function Footprint({ now, before }: { now: Readings; before?: Readings }) {
  const { t, lang } = useBay()
  const b = staticBalance(now),
    a = before && staticBalance(before)
  const scale =
    61 /
    Math.max(
      0.3,
      ...[b, ...(a ? [a] : [])].flatMap((s) => [
        ...s.hull.flatMap((p) => [Math.abs(p.x), Math.abs(p.z)]),
        Math.abs(s.com[0]),
        Math.abs(s.com[2]),
      ]),
    )
  const points = (state: typeof b) => state.hull.map((p) => [p.x * scale, p.z * scale].join(',')).join(' ')
  return (
    <svg className="ovw-footprint" viewBox="-80 -80 160 160" role="img" aria-label={t('support')}>
      <title>{lang === 'ru' ? 'Вид сверху · −Z вперёд' : 'Top view · −Z forward'}</title>
      <path d="M-75 0H75 M0-75V75M-6 -67L0 -75 6 -67" stroke="#839aab" strokeWidth="2" fill="none" />
      {a && (
        <g stroke="#dce3e8" opacity="0.7">
          <polygon points={points(a)} strokeDasharray="5 4" fill="none" strokeWidth="2" />
          <circle cx={a.com[0] * scale} cy={a.com[2] * scale} r="5" fill="none" strokeWidth="2" />
        </g>
      )}
      <polygon points={points(b)} stroke="var(--blue)" fill="#75d6fc26" strokeWidth="3" />
      {b.hull.map(({ x, z }, i) => (
        <circle key={i} cx={x * scale} cy={z * scale} r={4} fill="#9fe9ff" />
      ))}
      {b.mass > 0 && (
        <circle
          cx={b.com[0] * scale}
          cy={b.com[2] * scale}
          r="7"
          fill="var(--a)"
          stroke="white"
          strokeWidth="2"
        />
      )}
    </svg>
  )
}

export function Changes({
  from,
  to,
  preview = false,
}: {
  from: RobotBlueprint
  to: RobotBlueprint
  preview?: boolean
}) {
  const { t, lang } = useBay(),
    ru = lang === 'ru'
  const a = useMemo(() => analyze(from), [from])
  const b = useMemo(() => analyze(to), [to])
  const origin = staticBalance(a),
    target = staticBalance(b)
  const shift = b.com.map((n, i) => n - a.com[i])
  const margin =
    origin.margin !== undefined && target.margin !== undefined ? target.margin - origin.margin : undefined
  const changedSupport =
    a.hull.length !== b.hull.length || a.hull.some((p, i) => b.hull[i].x !== p.x || b.hull[i].z !== p.z)
  if (
    !preview &&
    !changedSupport &&
    !shift.some(Boolean) &&
    (['mass', 'power', 'draw', 'drive', 'lift', 'capacity'] as const).every((k) => a[k] === b[k])
  )
    return null
  return (
    <section className="ovw-changes">
      <h5>
        {preview ? (ru ? 'После установки' : 'Projected change') : ru ? 'С открытия гаража' : 'Since opening'}
      </h5>
      <div>
        <Footprint now={b} before={a} />
        <dl>
          <div>
            <dt>Δ {t('mass')}</dt>
            <dd>
              {delta(b.mass - a.mass)} {t('kg')}
            </dd>
          </div>
          <div>
            <dt>Δ {ru ? 'Резерв' : 'Headroom'}</dt>
            <dd>
              {delta((b.power - b.draw - a.power + a.draw) / 1000)} {t('kw')}
            </dd>
          </div>
          <div>
            <dt>Δ {ru ? 'Опора' : 'Margin'}</dt>
            <dd>{margin !== undefined ? delta(margin) + ' ' + t('m') : '—'}</dd>
          </div>
          {b.drive !== a.drive && (
            <div>
              <dt>Δ {ru ? 'Привод' : 'Drive'}</dt>
              <dd>
                {delta(b.drive - a.drive)} {t('n')}
              </dd>
            </div>
          )}
          {b.lift !== a.lift && (
            <div>
              <dt>Δ {ru ? 'Подъём' : 'Lift'}</dt>
              <dd>
                {delta(b.lift - a.lift)} {t('n')}
              </dd>
            </div>
          )}
          {b.draw !== a.draw && (
            <div>
              <dt>Δ {ru ? 'Расход' : 'Draw'}</dt>
              <dd>
                {delta((b.draw - a.draw) / 1000)} {t('kw')}
              </dd>
            </div>
          )}
          {b.capacity !== a.capacity && (
            <div>
              <dt>Δ {t('charge')}</dt>
              <dd>
                {delta((b.capacity - a.capacity) / 1000)} {t('kj')}
              </dd>
            </div>
          )}
        </dl>
      </div>
      <small>
        Δ {ru ? 'ЦМ' : 'CoM'} XYZ ·{' '}
        {a.mass && b.mass
          ? shift.map((n) => delta(Math.round(n * 1000) / 10)).join(' / ') + ' ' + (ru ? 'см' : 'cm')
          : '—'}
      </small>
    </section>
  )
}

export function Stats({
  robot,
  compact = false,
  expanded = false,
}: {
  robot: RobotBlueprint
  compact?: boolean
  expanded?: boolean
}) {
  const { t, profile, lang } = useBay()
  const ru = lang === 'ru'
  const a = useMemo(() => analyze(robot), [robot])
  const b = staticBalance(a)
  const warnings = validate(robot, profile.demo)
  if (a.power && a.draw > a.power) warnings.push('overload')
  if (a.lift > 0 && a.lift < a.mass * 9.81) warnings.push('noThrust')
  if (b.margin !== undefined && b.margin < 0) warnings.push('imbalance')
  const load = a.power ? (100 * a.draw) / a.power : undefined
  const detail = !compact || expanded
  const rows: [string, string][] = [
    [t('mass'), fmt(a.mass) + ' ' + t('kg')],
    [t('power'), fmt(a.power / 1000) + ' ' + t('kw')],
    [t('charge'), fmt(a.capacity / 1000) + ' ' + t('kj')],
  ]
  return (
    <>
      <div className="ovw-telemetry">
        <h5>{ru ? 'Расчёт сборки' : 'Build estimates'}</h5>
        <dl className="ovw-main-values">
          {rows.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className={'ovw-load' + (a.draw > a.power ? ' limited' : '')}>
          <span>{t('load')}</span>
          <b>{load === undefined ? '—' : Math.round(load) + '%'}</b>
          <div>
            <i style={{ width: Math.min(load ?? 0, 100) + '%' }} />
          </div>
        </div>
        {detail && (
          <>
            <dl className="ovw-data">
              <div>
                <dt>{t('draw')}</dt>
                <dd>
                  {fmt(a.draw / 1000)} {t('kw')}
                </dd>
              </div>
              {(a.drive > 0 || !a.lift) && (
                <div>
                  <dt>{ru ? 'Тяга привода' : 'Drive force'}</dt>
                  <dd>
                    {fmt(a.drive)} {t('n')}
                  </dd>
                </div>
              )}
              {a.lift !== 0 && (
                <div>
                  <dt>{ru ? 'Тяга по Y' : 'Vertical lift'}</dt>
                  <dd>
                    {fmt(a.lift)} {t('n')}
                  </dd>
                </div>
              )}
              {a.speed > 0 && (
                <div>
                  <dt>{t('speed')}</dt>
                  <dd>
                    {fmt(a.speed)} {t('ms')}
                  </dd>
                </div>
              )}
              <div>
                <dt>{t('duration')}</dt>
                <dd>{a.draw ? Math.round(a.runtime) + ' ' + t('s') : '—'}</dd>
              </div>
            </dl>
            <div className="ovw-support">
              <Footprint now={a} />
              <span>{ru ? 'Центр масс · XYZ' : 'Center of mass · XYZ'}</span>
              <b>{b.mass ? b.com.map(fmt).join(' / ') + ' ' + t('m') : '—'}</b>
              <span>{t('stability')}</span>
              <b>{b.margin === undefined ? '—' : fmt(b.margin) + ' ' + t('m')}</b>
            </div>
            {expanded && (
              <>
                <p className="ovw-note">
                  {ru
                    ? 'Статика на горизонтали. Показан контур опоры и проекция центра масс.'
                    : 'Static on level ground. Support polygon and projected center of mass.'}
                </p>
                <h5>{t('geometry')}</h5>
                <small>
                  {a.size.map(fmt).join(' × ')} {t('m')}
                </small>
              </>
            )}
          </>
        )}
      </div>
      {warnings.slice(0, expanded ? 6 : 2).map((w) => (
        <p className="ovw-alert" key={w}>
          <AlertTriangle size={15} />
          {t(w)}
        </p>
      ))}
    </>
  )
}
