import { AlertTriangle } from 'lucide-react'
import type { RobotBlueprint } from '../shared'
import { analyze, validate } from './graph'
import { useBay } from './context'
import type { Term } from './i18n'

const fmt = (n: number) => Math.round(n * 100) / 100

export function Stats({
  robot,
  compact = false,
  expanded = false,
}: {
  robot: RobotBlueprint
  compact?: boolean
  expanded?: boolean
}) {
  const { t, profile } = useBay()
  const a = analyze(robot)
  const warnings = validate(robot, profile.demo)
  if (a.power && a.draw > a.power) warnings.push('overload')
  if (a.lift > 0 && a.lift < a.mass * 9.81) warnings.push('noThrust')
  if (a.margin < 0) warnings.push('imbalance')
  const rows: [Term, string][] = [
    ['mass', fmt(a.mass) + ' ' + t('kg')],
    ['power', fmt(a.power / 1000) + ' ' + t('kw')],
    ['charge', fmt(a.capacity / 1000) + ' ' + t('kj')],
    ['load', (a.power ? Math.round((100 * a.draw) / a.power) : 0) + '%'],
    ['lift', fmt(a.lift || a.drive) + ' ' + t('n')],
    ['speed', fmt(a.speed) + ' ' + t('ms')],
    ['duration', fmt(a.runtime) + ' ' + t('s')],
  ]
  const scale =
    66 /
    Math.max(
      1,
      ...a.hull.flatMap((p) => [Math.abs(p.x), Math.abs(p.z)]),
      Math.abs(a.com[0]),
      Math.abs(a.com[2]),
    )
  return (
    <>
      <dl className="ovw-data">
        {rows.slice(0, compact && !expanded ? 3 : 7).map(([term, value]) => (
          <div key={term}>
            <dt>{t(term)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {expanded && (
        <div className="ovw-support">
          <svg viewBox="-80 -80 160 160" aria-label={t('support')}>
            <path d="M-80 0H80 M0-80V80" fill="none" stroke="#738794" strokeDasharray="4 3" />
            <polygon
              points={a.hull.map((p) => [p.x * scale, p.z * scale].join(',')).join(' ')}
              stroke="#80e5fa"
              fill="#80e5fa22"
              strokeWidth={2}
            />
            <circle cx={a.com[0] * scale} cy={a.com[2] * scale} r="6" fill="#ff6526" stroke="white" />
          </svg>
          <label>{t('com')} · XYZ</label>
          <b>
            {a.com.map(fmt).join(' / ')} {t('m')}
          </b>
          <label>{t('geometry')}</label>
          <b>
            {a.size.map(fmt).join(' × ')} {t('m')}
          </b>
          <label>{t('stability')}</label>
          <b>
            {fmt(a.margin)} {t('m')}
          </b>
        </div>
      )}
      {warnings.slice(0, expanded ? 6 : 2).map((w) => (
        <p className="ovw-alert" key={w}>
          <AlertTriangle size={15} />
          {t(w)}
        </p>
      ))}
    </>
  )
}
