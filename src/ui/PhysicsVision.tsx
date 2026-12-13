import { useLayoutEffect, useState } from 'react'
import { Activity, ArrowUpRight, CircleDot, ChevronDown, ScanLine, TriangleAlert, X } from 'lucide-react'
import { parts } from '../catalog'
import { measurements } from '../sim/measurements'
import { assignment, balance, latestContact, stateOf, vectorScale, type VisionMode } from '../vision'
import { useGame, useText } from './Common'
import './vision.css'

const fmt = (x: number | undefined, d = 0) => (x != null && Number.isFinite(x) ? x.toFixed(d) : '—')
const pct = (x: number | undefined) => (x == null ? '—' : fmt(x * 100) + '%')
const modes = ['balance', 'forces', 'damage'] as const
const labels = {
  balance: ['Баланс', 'Balance'],
  forces: ['Силы', 'Forces'],
  damage: ['Повреждения', 'Damage'],
  unknown: ['Нет данных', 'Unavailable'],
  detached: ['Отрыв', 'Detached'],
  failed: ['Отказ', 'Failed'],
  critical: ['Критично', 'Critical'],
  worn: ['Повреждение', 'Worn'],
  ok: ['Исправно', 'Intact'],
  impact: ['Удар', 'Impact'],
  contact: ['Контакт', 'Contact'],
  crush: ['Сжатие', 'Compression'],
  heat: ['Перегрев', 'Overheat'],
  wear: ['Трение', 'Friction'],
  detach: ['Отрыв', 'Detached'],
} as const

export function PhysicsVision() {
  const g = useGame(),
    t = useText(),
    lang = g.options.lang,
    stage = g.stage
  const [details, expand] = useState(false)
  const [id, select] = useState<string>()
  const replay = g.mode === 'replay',
    bot = g.frame.robots[g.focus],
    bp = g.config.robots[g.focus]
  const frames = (replay ? g.cues : g.recording?.recent) ?? []
  const mode: VisionMode = g.vision ? stage.visionMode : 'damage'
  const read = balance(bp, bot),
    contact = latestContact(frames, g.tick, g.focus)
  const byId = new Map(bot.parts.map((p) => [p.id, p]))
  const lost = bot.parts.filter((p) => p.detached)
  const failed = bot.parts.filter((p) => !p.detached && stateOf(p) === 'failed')
  const motors = bp.parts.filter((p) => parts[p.type]?.cat === 'motor')
  const rotor = bp.parts.find((p) => ['rotor', 'weapon'].includes(parts[p.type]?.cat))
  const connections = bot.connections ?? []
  const broken = connections.filter((l) => l.health <= 0)
  const spec =
    bp.parts.find((p) => p.id === id) ??
    bp.parts.find(
      (p) =>
        p.id ===
        (mode === 'damage'
          ? (lost[0] ?? failed[0])?.id
          : mode === 'balance'
            ? read.wheels[0]?.id
            : contact?.part),
    ) ??
    bp.parts[0]
  const part = spec && byId.get(spec.id)
  const has = assignment(spec?.type)
  const links = connections.filter((l) => l.a === spec?.id || l.b === spec?.id)
  const event = spec && latestContact(frames, g.tick, g.focus, spec.id)
  const powerLost =
    motors.length > 0 &&
    motors.every((p) => {
      const s = byId.get(p.id)
      return s && (s.detached || s.function <= 0)
    })
  const thrusters = bp.parts
    .filter((p) => parts[p.type]?.cat === 'thrust')
    .map((p) => byId.get(p.id))
    .filter((p) => p && !p.detached)
  const hasForces = bot.parts.some((p) => measurements(p)?.length)
  const velocity = Math.hypot(...bot.v)
  const selected = details || mode === 'damage' ? spec?.id : undefined
  useLayoutEffect(() => {
    stage.visionSelection = selected
    stage.visionHit = contact
    return () => {
      stage.visionSelection = undefined
      stage.visionHit = undefined
    }
  }, [stage, selected, contact])

  const toggle = (key: keyof typeof stage.vectors) => {
    stage.vectors[key] = !stage.vectors[key]
    g.onUpdate()
  }
  const channels = [
    ['velocity', t('Скорость', 'Velocity'), 'm/s'],
    ['forces', t('Силы', 'Forces'), 'N'],
    ['impacts', t('Импульс', 'Impulse'), 'N·s'],
  ] as const
  const linked = read.wheels.length - read.detached
  const source = replay ? t('Запись', 'Replay') : t('Симуляция', 'Simulation')
  const label = (key: keyof typeof labels) => labels[key][lang === 'ru' ? 0 : 1]
  const picked = part && !part.detached ? part : undefined
  const partStatus = (key: string) => {
    const health = stateOf(byId.get(key))
    return <b data-status={health}>{label(health)}</b>
  }
  const legend = (kind: keyof typeof stage.vectors, label: string, value: string) => (
    <div className="pv-reading" data-channel={kind} data-disabled={!stage.vectors[kind]}>
      <ArrowUpRight />
      {label}
      <b>{value}</b>
    </div>
  )
  return (
    <aside className="pv metrics" aria-label="Physics Vision" data-mode={mode} data-expanded={details}>
      <header>
        <ScanLine />
        <strong>{g.vision ? 'Physics Vision' : 'X-Ray'}</strong>
        {g.xray && g.vision && <em>X</em>}
        <span>g {fmt(g.frame.gravity, 2)}</span>
      </header>
      {g.vision && (
        <div className="pv-tabs">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                stage.visionMode = m
                select(undefined)
                g.onUpdate()
              }}
            >
              {label(m)}
            </button>
          ))}
        </div>
      )}
      <div className="pv-body" key={mode + (details ? '-deep' : '')}>
        <div className="pv-primary">
          <div>
            <small>{t('Масса', 'Mass')}</small>
            <b>{fmt(bot.mass, 1)}</b> kg
          </div>
          <div>
            <small>{t('Скорость', 'Speed')}</small>
            <b>{fmt(velocity, 1)}</b> m/s
          </div>
        </div>
        {!details && mode === 'balance' && (
          <>
            <div className="pv-reading pv-support" data-loaded={read.loaded > 0}>
              <CircleDot />
              {read.unknown
                ? t('Данные неполны', 'Partial data')
                : !linked
                  ? t('Нет колёсной опоры', 'No wheel support')
                  : read.loaded
                    ? t('Опора', 'Support')
                    : t('Нет контакта колёс', 'No wheel contact')}
              {linked > 0 && (
                <b>
                  {read.loaded}/{linked}
                </b>
              )}
            </div>
            {read.loaded > 0 && (
              <div className="pv-reading pv-load">
                {t('Нагрузка колёс', 'Wheel loads')}
                <b>Σ {fmt(read.total)} N</b>
              </div>
            )}
            {linked > 0 && (
              <div className="pv-loads">
                {read.wheels
                  .filter((w) => !w.part?.detached)
                  .map((w) => (
                    <button
                      key={w.id}
                      onClick={() => {
                        select(w.id)
                        expand(true)
                      }}
                      title={t('Доля суммарной нагрузки', 'Share of total load')}
                    >
                      {w.id}
                      <b>{w.load == null ? '—' : fmt(w.load) + ' N'}</b>
                      <i
                        style={{
                          width:
                            (read.total && w.load ? Math.min(100, (100 * w.load) / read.total) : 0) + '%',
                        }}
                      />
                    </button>
                  ))}
              </div>
            )}
            {read.margin !== undefined && (
              <div className="pv-reading" data-status={read.margin < 0 ? 'critical' : 'ok'}>
                {t('Стат. запас', 'Static margin')}
                <b>{fmt(read.margin, 2)} m</b>
              </div>
            )}
            <div className="pv-caption">
              {read.estimated
                ? t('Контур оценён по центрам колёс', 'Outline estimated from wheels')
                : read.points.length && read.plane === undefined
                  ? t('Нет общей плоскости', 'No common plane')
                  : t('ЦМ · Центр масс', 'COM · Centre of mass')}
            </div>
          </>
        )}
        {!details && mode === 'forces' && (
          <>
            {legend('velocity', t('Скорость', 'Velocity'), fmt(velocity, 2) + ' m/s')}
            {legend(
              'forces',
              t('Реакции опоры Σ', 'Wheel loads Σ'),
              linked && !read.unknown ? fmt(read.total) + ' N' : '—',
            )}
            {!!thrusters.length &&
              legend(
                'forces',
                t('Тяга Σ', 'Thrust Σ'),
                fmt(thrusters.reduce((sum, p) => sum + (p?.thrust ?? 0), 0)) + ' N',
              )}
            {legend(
              'impacts',
              t('Последний удар', 'Last impact'),
              contact ? fmt(contact.impulse, 1) + ' N·s' : '—',
            )}
            {contact && (
              <div className="pv-caption">
                {contact.part} · {contact.kind === 'impact' ? t('Удар', 'Impact') : t('Контакт', 'Contact')} ·{' '}
                {fmt((g.tick - contact.tick) / 60, 1)} s
              </div>
            )}
            <div className="pv-caption">
              {hasForces
                ? t(
                    'Жёлтый — опора и тяга · оранжевый — касательная',
                    'Amber · support and thrust / orange · tangential',
                  )
                : t('Нет векторов сил в этом кадре', 'No force vectors in this frame')}
            </div>
          </>
        )}
        {!details && mode === 'damage' && (
          <>
            <div className="pv-reading" data-status={lost.length ? 'failed' : 'ok'}>
              <X />
              {t('Отрывы', 'Detached')}
              <b>
                {lost.length} / {bot.parts.length}
              </b>
            </div>
            <div className="pv-reading" data-status={broken.length ? 'critical' : 'ok'}>
              {t('Разрывы связей', 'Broken links')}
              <b>{bot.connections ? broken.length + ' / ' + connections.length : '—'}</b>
            </div>
            {powerLost && (
              <div className="pv-reading" data-status="failed">
                <TriangleAlert />
                {t('Привод отключён', 'Drive offline')}
              </div>
            )}
            {!bot.energy && (
              <div className="pv-reading" data-status="failed">
                <TriangleAlert />
                {t('Нет питания', 'No power')}
              </div>
            )}
            {rotor && (
              <div className="pv-reading">
                {parts[rotor.type][lang]}
                {partStatus(rotor.id)}
              </div>
            )}
            {!!lost.length && (
              <div className="pv-caption">
                {t('Отрыв', 'Lost')} · {lost.map((p) => p.id).join(' / ')}
              </div>
            )}
            <div className="pv-caption">
              {t('× Отрыв или отказ · ◇ Выбор', '× Lost or failed · ◇ Selected')}
            </div>
          </>
        )}
        {details && mode === 'balance' && (
          <>
            <div className="pv-reading">
              {t('Опора', 'Support')}
              <b>
                {read.loaded} / {linked}
              </b>
            </div>
            <div className="pv-caption">
              {read.estimated
                ? t('Оценка контура по колёсам', 'Estimated wheel outline')
                : t('Нагрузка подвески · доля суммы реакций', 'Suspension load · fraction of total reaction')}
            </div>
            {read.margin !== undefined && (
              <div className="pv-caption">
                {t('Запас на горизонтали в покое', 'At rest on a level plane')} · {fmt(read.margin, 3)} m
              </div>
            )}
          </>
        )}
        {details && mode === 'forces' && (
          <>
            {channels.map(([key, name, unit]) => (
              <button
                className="layer"
                key={key}
                data-channel={key}
                aria-pressed={stage.vectors[key]}
                onClick={() => toggle(key)}
              >
                {name} · 1 m ↔ {vectorScale[key]} {unit}
              </button>
            ))}
            <div className="pv-caption">
              {t('Длина до', 'Display cap')} {vectorScale.max} m ·{' '}
              {t('Удар виден 1,5 с', 'Impact held for 1.5 s')}
            </div>
            {contact && (
              <div className="pv-caption">
                {contact.part} · {fmt(contact.impulse, 2)} N·s ·{' '}
                {contact.attacker < 0
                  ? t('Источник неизвестен', 'Unknown source')
                  : g.config.robots[contact.attacker]?.name}{' '}
                · #{contact.tick}
              </div>
            )}
          </>
        )}
        {(details || mode === 'damage') && spec && (
          <>
            <select
              aria-label={t('Деталь', 'Part')}
              value={spec.id}
              onChange={(e) => {
                select(e.target.value)
                e.currentTarget.blur()
              }}
            >
              {bp.parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {parts[p.type]?.[lang]}
                </option>
              ))}
            </select>
            <div className="pv-reading">
              {spec.id} · {part ? fmt(part.hp * 100) + '% HP' : '—'}
              {partStatus(spec.id)}
            </div>
          </>
        )}
        {details && (
          <>
            {part && (
              <>
                <div className="pv-reading">
                  {t('Функция', 'Function')}
                  <b>{pct(part.function)}</b>
                </div>
                <div className="pv-reading">
                  {t('Температура', 'Temperature')}
                  <b>{fmt(part.temp, 1)} °C</b>
                </div>
                <div className="pv-reading">
                  RPM<b>{has.rpm && picked ? fmt(picked.rpm, 1) : '—'}</b>
                </div>
                <div className="pv-reading">
                  {t('Нагрузка', 'Wheel load')}
                  <b>{has.wheel && picked ? fmt(picked.load, 1) + ' N' : '—'}</b>
                </div>
                <div className="pv-reading">
                  {t('Тяга', 'Thrust')}
                  <b>{has.thrust && picked ? fmt(picked.thrust, 1) + ' N' : '—'}</b>
                </div>
                {has.wheel && picked && read.total > 0 && (
                  <div className="pv-reading">
                    {t('Доля нагрузки', 'Load share')}
                    <b>{pct(picked.load / read.total)}</b>
                  </div>
                )}
                {mode === 'forces' &&
                  picked &&
                  measurements(picked)?.map((s, i) => (
                    <div className="pv-caption" key={i}>
                      F · XYZ {s.force.map((v) => fmt(v, 1)).join(' / ')} N
                    </div>
                  ))}
                {event && (
                  <div className="pv-caption">
                    {t('Событие', 'Event')} #{event.tick} ·{' '}
                    {labels[event.kind as keyof typeof labels]
                      ? label(event.kind as keyof typeof labels)
                      : '—'}{' '}
                    · −{fmt(event.damage * 100, 1)}% HP
                  </div>
                )}
              </>
            )}
            <div className="pv-block">
              {t('Крепления', 'Connections')} · {spec?.id}
            </div>
            {links.map((l) => (
              <div
                key={l.id}
                className="pv-reading"
                data-status={l.health <= 0 ? 'failed' : l.health > 0.6 ? 'ok' : 'worn'}
              >
                {l.id}
                <b>{l.health <= 0 ? t('Разрыв', 'Broken') : pct(l.health)}</b>
              </div>
            ))}
            {!links.length && <div className="pv-caption">—</div>}
            <div className="pv-block">
              {source} · #{g.frame.tick}
            </div>
            <div className="pv-caption">{t('ЦМ', 'COM')} XYZ · m</div>
            <div className="pv-caption">{bot.com.map((x) => fmt(x, 3)).join(' / ')}</div>
            <div className="pv-caption">g {fmt(g.frame.gravity, 2)} m/s²</div>
            {(g.xray || mode === 'damage') && (
              <div className="pv-caption">
                {t('Питание', 'Power')} · {fmt(bot.power / 1000, 2)} kW ·{' '}
                {bp.parts
                  .filter(
                    (p) =>
                      parts[p.type]?.cat === 'battery' &&
                      byId.get(p.id)?.function &&
                      !byId.get(p.id)?.detached,
                  )
                  .map((p) => p.id)
                  .join(' / ') || '—'}
              </div>
            )}
            <div className="pv-caption">
              — {t('Нет данных или неприменимо', 'Unavailable or not applicable')}
            </div>
          </>
        )}
      </div>
      <button
        className="pv-expand"
        aria-label={details ? t('Свернуть', 'Less') : t('Подробнее', 'Details')}
        aria-expanded={details}
        onClick={() => expand(!details)}
      >
        <Activity />
        {details ? t('Свернуть', 'Less') : t('Подробнее', 'Details')}
        <span>{source}</span>
        <ChevronDown />
      </button>
    </aside>
  )
}
