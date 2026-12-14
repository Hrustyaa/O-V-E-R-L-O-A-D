import { FocusStrike } from './Strike'
import { PhysicsVision } from './PhysicsVision'
import { noticeText, mechanismStatus } from './damageNotices'
import { classifyImpact, noticeAt } from '../impactPresentation'
import './combat.css'
import { Target } from './Target'
import { useEffect, useState } from 'react'
import {
  Pause,
  Play,
  StepForward,
  RotateCcw,
  ScanLine,
  Video,
  Download,
  ChevronRight,
  BatteryCharging,
  Thermometer,
  Timer,
  ArrowLeft,
} from 'lucide-react'
import { parts, arenas } from '../content'
import { keyName } from '../input'
import { challenges } from '../sim/challenges'
import type { ReplayFrame, RobotBlueprint, RobotRuntime } from '../shared'
import { useGame, useText, format, Go, Emblem } from './Common'
import { speedOf, sample, exportData, type Recording } from '../replay'
import { extent } from '../workshop/graph'

function Layout({ bp, bot }: { bp: RobotBlueprint; bot: RobotRuntime }) {
  const g = bp.parts
    .map((p, i) => ({ p, s: extent(p), r: bot.parts.find((x) => x.id === p.id)!, i }))
    .sort((a, b) => a.p.p[1] - b.p.p[1])
  const w = Math.max(...g.map(({ p, s }) => Math.abs(p.p[0]) + s[0] / 2)),
    h = Math.max(...g.map(({ p, s }) => Math.abs(p.p[2]) + s[2] / 2))
  return (
    <svg className="layout" viewBox={[-w, -h, 2 * w, 2 * h].join(' ')}>
      {g.map(
        ({ p, s, r }) =>
          r && (
            <rect
              key={p.id}
              x={p.p[0] - s[0] / 2}
              y={p.p[2] - s[2] / 2}
              width={s[0]}
              height={s[2]}
              stroke="#0d171d"
              strokeWidth={0.04}
              fill={r.detached ? '#ff3d31' : r.hp < 0.45 ? '#ff7e2c' : r.hp < 0.94 ? '#ffd377' : '#a7d8e3'}
              opacity={r.detached ? 0.36 : 0.9}
            />
          ),
      )}
    </svg>
  )
}
export function DamageMap({ record }: { record: Recording }) {
  return <Layout bp={record.config.robots[record.player]} bot={record.frames.at(-1)!.robots[record.player]} />
}
function Graphs({ a, b, index }: { a: ReplayFrame[]; b?: ReplayFrame[]; index: number }) {
  const labels = ['m/s', 'RPM', 'kJ', '°C', 'N·s']
  // Align recorded time, since a detach inserts an extra key in just one run.
  const end = a.at(-1)?.tick ?? 0,
    start = Math.max(0, end - 720)
  const points = a
    .slice(-121)
    .filter((f) => f.tick >= start)
    .map((f) => sample(f, index))
  const other = b?.filter((f) => f.tick >= start && f.tick <= end).map((f) => sample(f)) ?? []
  const last = points.at(-1),
    ref = other.at(-1)
  return (
    <div className="graphs">
      {labels.map((l, i) => {
        const chart = (p: number[][]) =>
          p.map((v) => [((v[0] * 60 - start) / 720) * 160, 27 - (v[i + 1] * 25) / max].join(',')).join(' ')
        const max = Math.max(0.01, ...[...points, ...other].map((p) => p[i + 1]))
        return (
          <div key={l}>
            <div>
              {l} <b>{last?.[i + 1].toFixed(1)}</b>
              {b && (
                <span>
                  Δ {last && ref && last[0] === ref[0] ? (last[i + 1] - ref[i + 1]).toFixed(2) : '—'}
                </span>
              )}
            </div>
            <svg viewBox="0 0 160 29">
              <polyline points={chart(points)} stroke="#87e8ff" fill="none" strokeWidth="1.8" />
              {b && <polyline points={chart(other)} stroke="#ff6619" fill="none" strokeWidth="1.4" />}
            </svg>
          </div>
        )
      })}
    </div>
  )
}
function ReplayControls({ back }: { back: () => void }) {
  const g = useGame(),
    t = useText(),
    a = g.clip!.frames
  return (
    <div className="replay glass">
      <input
        type="range"
        aria-label={t('Время повтора', 'Replay timeline')}
        min={a[0].tick}
        max={a.at(-1)!.tick}
        step={1}
        value={g.tick}
        onKeyDown={(e) => {
          // The controller ignores input fields. Retain timeline navigation after seeking.
          if (e.repeat || e.ctrlKey || e.metaKey) return
          for (const action of ['vision', 'xray', 'pause', 'camera', 'photo'] as const)
            if (e.code === g.options.keys[action]) {
              e.preventDefault()
              g.act(action)
              return
            }
        }}
        onChange={(e) => {
          g.scrub(+e.target.value)
        }}
      />
      <div className="actions">
        <button className="btn" onClick={back}>
          <ArrowLeft />
          {t('Назад', 'Back')}
        </button>
        <button
          className="btn hot"
          aria-label="Play / pause"
          onClick={() => {
            if (g.tick >= a.at(-1)!.tick) g.scrub(a[0].tick)
            g.pause(!g.paused)
          }}
        >
          {g.paused ? <Play /> : <Pause />}
        </button>
        <span>
          {format(g.tick / 60)} / {format(a.at(-1)!.tick / 60)}
        </span>
        {[0.25, 0.5, 1, 2].map((speed) => (
          <button
            className={'btn ' + (g.rate === speed ? 'lit' : '')}
            key={speed}
            onClick={() => {
              g.setRate(speed)
              g.onUpdate()
            }}
          >
            {speed}×
          </button>
        ))}
        <select
          value={g.focus}
          onChange={(e) => {
            g.focus = +e.target.value
            e.currentTarget.blur()
            g.onUpdate()
          }}
        >
          {g.config.robots.map((r, i) => (
            <option key={i} value={i}>
              {r.name}
            </option>
          ))}
        </select>
        <button className="btn" onClick={() => g.act('camera')}>
          <Video />
          {g.camera}
        </button>
        <button className="btn" onClick={() => g.act('vision')}>
          V
        </button>
        <button className="btn" onClick={() => g.act('xray')}>
          X
        </button>
      </div>
    </div>
  )
}
type Props = {
  back: () => void
  reset: () => void
  garage: () => void
  compare?: Recording
  wave: number
  network: string
}
export function Match({ back, reset, garage, compare, wave, network }: Props) {
  const g = useGame(),
    t = useText(),
    [, refresh] = useState(0)
  useEffect(() => {
    g.onUpdate = () => refresh((n) => n + 1)
    return () => {
      g.onUpdate = () => {}
    }
  }, [g])
  const { frame: f, config: c, player, focus, paused } = g
  const me = f.robots[focus],
    bp = c.robots[focus],
    a = arenas[c.arena],
    keys = g.options.keys
  const replay = g.mode === 'replay',
    lab = ['lab', 'challenge', 'sandbox'].includes(c.mode) && !replay
  const task = c.challenge && challenges[c.challenge - 1],
    mins = c.duration ? c.duration - g.tick / 60 : g.tick / 60
  const allFrames = g.recording?.record.frames
  const [charts, show] = useState(c.mode === 'lab')
  const [target, aim] = useState(-1)
  const rival = f.robots
    .map((r, i) => ({ i, r, d: Math.hypot(...r.com.map((v, j) => v - me.com[j])) }))
    .filter((x) => x.i !== focus && !x.r.out)
    .sort((a, b) => a.d - b.d)[0]?.i
  const choice = target >= 0 && target !== focus && !f.robots[target]?.out ? target : rival
  const loss = me.parts.filter((p) => p.detached).length
  const flyer = bp.parts.some((p) => parts[p.type].cat === 'thrust' && p.type !== 'booster')
  if (g.photo && (!paused || replay)) return null
  const hit = g.latestHit
  const reviewing = replay && g.highlight?.event.robot === focus
  const notices =
    g.vision || g.xray || reviewing
      ? []
      : noticeAt(replay ? g.clip!.frames : g.recording.recent, f, bp, focus, g.tick)
  const alerts = notices.filter((n) => n.priority >= 2)
  if (!alerts.length && notices.length) alerts.push(notices[0])
  const lines = alerts.slice(0, 3).map((n) => noticeText(n, bp, me, g.options.lang))
  const rotor = bp.parts.find((p) => parts[p.type].cat === 'rotor')
  const shaft = rotor && me.parts.find((p) => p.id === rotor.id)
  const weapon = bp.parts.find((x) => ['weapon', 'rotor'].includes(parts[x.type].cat))
  const affected = weapon && me.parts.find((p) => p.id === weapon.id)
  const toolAlert = alerts
    .slice(0, 3)
    .some((n) => n.event.part === weapon?.id && (n.reason === 'failed' || n.reason === 'detached'))
  const intro = g.delay > 0 && !lab && !replay && !g.xray && !g.vision
  const spectate = !replay && !!f.robots[player].out
  return (
    <div className={intro ? 'match entering' : 'match'}>
      {replay && g.highlight && !g.vision && !g.xray && g.highlight.event.robot === focus && (
        <FocusStrike info={g.highlight} />
      )}
      {choice !== undefined &&
        (lab || replay || g.tick >= 39) &&
        !(replay && g.highlight) &&
        !g.xray &&
        !g.vision &&
        !paused && <Target index={choice} />}
      <div className="hud-head">
        <div className="minilogo">
          {replay ? 'Engineering Replay' : task ? task[g.options.lang] : a.variant} <em>//</em>{' '}
          {c.mode === 'survival' ? 'W ' + wave + '/5' : a.name}
        </div>
        <div className="clock">
          <Timer />
          {format(mins)}
        </div>
        <button className="btn" aria-label={t('Пауза', 'Pause')} onClick={() => g.pause(!paused)}>
          {paused ? <Play /> : <Pause />}
        </button>
      </div>
      {!replay && !lab && (
        <div className="roster">
          {f.robots.map((r, i) => (
            <button
              key={i}
              onClick={() => aim(i === target ? -1 : i)}
              className={choice === i ? 'tracked' : ''}
              style={{ borderColor: c.robots[i].color, opacity: r.out ? 0.53 : 1 }}
            >
              <Emblem n={i} />
              {c.robots[i].name} {i === player ? '◀' : ''}
              <b>{r.out ? 'OUT' : Math.round(r.score)}</b>
            </button>
          ))}
        </div>
      )}
      {!replay && lab && (
        <div className="lab">
          <div className="actions">
            <button className="btn" onClick={reset} aria-label={t('Сброс', 'Reset')}>
              <RotateCcw />
            </button>
            <button className="btn" onClick={() => show(!charts)}>
              {t('Графики', 'Graphs')}
            </button>
            <button className="btn" title="CSV" onClick={() => exportData(allFrames, player)}>
              <Download />
              CSV
            </button>
            <button className="btn" onClick={() => g.surrender()}>
              {task && g.experiment?.referenceReady
                ? t('Замер записан · Завершить', 'Recorded · Finish')
                : t('Завершить', 'Finish')}
            </button>
          </div>
          {charts && (
            <div className="glass">
              {compare && (
                <div className="lab-runs">
                  <span>A · {bp.name}</span>
                  <span>B · {compare.config.robots[0].name}</span>
                  <small>
                    Δ A − B · {((allFrames.at(-1)?.tick ?? 0) / 60).toFixed(2)} {t('с', 's')}
                  </small>
                </div>
              )}
              <Graphs a={allFrames} b={compare?.frames} index={player} />
            </div>
          )}
        </div>
      )}
      {task && !replay && !g.vision && !g.xray && (
        <div className="task glass">
          {t(...task.goal)}
          <strong>{g.experiment?.progress}</strong>
          {task.id === 13 && <kbd>{keyName(keys.gravity)}</kbd>}
        </div>
      )}
      {(g.vision || g.xray) && <PhysicsVision key={focus} />}
      <div className={'vitals glass ' + (replay ? 'raised' : '')}>
        {lines.length > 0 && (
          <div key={'damage-' + focus + '-' + alerts[0].event.id} className="lost combat-alert">
            <b>
              {bp.name} · #{focus + 1}
              {alerts.length > lines.length && ' · +' + (alerts.length - lines.length)}
            </b>
            {lines.map((line, i) => (
              <span key={alerts[i].kind + '-' + alerts[i].event.id}>
                {line.title} · {line.part}
              </span>
            ))}
            {lines.length === 1 && <small>{lines[0].detail}</small>}
          </div>
        )}
        <Layout bp={bp} bot={me} />
        <div>
          <b>{bp.name}</b> {loss > 0 && <span className="red">−{loss}</span>}
          <div className="meter">
            <BatteryCharging />
            <i>
              <s style={{ width: Math.min(100, (100 * me.energy) / (me.capacity || 1)) + '%' }} />
            </i>
            <span className={me.energy < me.capacity * 0.15 ? 'red' : ''}>
              {Math.round(me.energy / 1000)} kJ
            </span>
          </div>
          <div className="meter heat">
            <Thermometer />
            <i>
              <s style={{ width: Math.min(100, me.temp) + '%' }} />
            </i>
            {Math.round(me.temp)} °C
          </div>
        </div>
      </div>
      <div className={'speed ' + (replay ? 'raised' : '')}>
        <b>{Math.round(speedOf(f, focus) * 3.6)}</b> KM/H
        <div>
          {shaft && !shaft.detached
            ? Math.round(Math.abs(shaft.rpm)) + ' RPM'
            : flyer
              ? 'ALT'
              : t('ХОД', 'DRIVE')}{' '}
          {flyer && ' · ' + me.p[1].toFixed(1) + ' m'}
        </div>
      </div>
      {g.tick > 55 && weapon && affected && !toolAlert && (
        <div className="mechanism">
          {parts[weapon.type][g.options.lang]} ·{' '}
          {mechanismStatus(affected, me.energy, g.options.lang) ?? keyName(keys.primary)}
        </div>
      )}
      {network && <div className="toast">{network}</div>}
      {hit &&
        !(replay && g.highlight) &&
        hit.robot === focus &&
        !g.vision &&
        !g.xray &&
        g.tick - hit.tick < 44 &&
        g.tick >= hit.tick &&
        classifyImpact(hit).band === 'heavy' && (
          <div key={hit.id} className="impact combat-hit">
            <strong>{t('Сильный удар', 'Heavy impact')}</strong>
            {Math.round(hit.impulse)} N·s {hit.kind === 'detach' ? '// ' + hit.part : ''}
          </div>
        )}
      {intro && (
        <>
          <div className="countdown" key={Math.ceil(g.delay)}>
            {Math.ceil(g.delay)}
          </div>
          <div className="entry-line">
            {c.robots.map((r, i) => {
              const module = r.parts.find(
                (p) => ['weapon', 'rotor'].includes(parts[p.type].cat) || p.type === 'wedge',
              )
              return (
                <div key={i} style={{ borderColor: r.color }}>
                  <b>{r.name}</b>
                  <span>
                    {f.robots[i].mass.toFixed(0)} {t('кг', 'kg')} ·{' '}
                    {module ? parts[module.type][g.options.lang] : t('Корпус', 'Chassis')}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="entry-goal">
            {t('Выведите соперника из строя или победите по очкам', 'Disable your opponent or win on points')}
          </div>
        </>
      )}
      {!lab && !replay && !paused && g.delay === 0 && g.tick < 39 && !g.vision && !g.xray && (
        <div className="fight-word">{t('БОЙ', 'FIGHT')}</div>
      )}
      {me.immobilized > 1 && !me.out && (
        <div className="danger">
          {me.energy <= 0 ? t('Нет энергии', 'No energy') : t('Нет движения', 'Immobile')} ·{' '}
          {Math.ceil(10 - me.immobilized)} s
        </div>
      )}
      {spectate && (
        <button
          className="btn observe"
          onClick={() => {
            g.focus = (focus + 1) % f.robots.length
          }}
        >
          {t('Наблюдать', 'Spectate')} <ChevronRight />
        </button>
      )}
      {!replay && (
        <div className="hints">
          {g.tick < 480 && (
            <>
              <kbd>
                {['forward', 'left', 'back', 'right']
                  .map((x) => keyName(keys[x as keyof typeof keys]))
                  .join('')}
              </kbd>
              {t('Ход', 'Drive')}
              <kbd>{keyName(keys.primary)}</kbd>
              {weapon ? parts[weapon.type][g.options.lang] : t('Группа 1', 'Group 1')}
              {flyer && (
                <>
                  <kbd>
                    {keyName(keys.lift)} / {keyName(keys.down)}
                  </kbd>
                  {g.input.manual ? 'MAN' : 'ALT'}
                </>
              )}
            </>
          )}
          <button onClick={() => g.act('camera')}>
            <kbd>{keyName(keys.camera)}</kbd>
            <Video />
          </button>
          <button onClick={() => g.act('vision')}>
            <kbd>{keyName(keys.vision)}</kbd>
            <ScanLine />
          </button>
          <button onClick={() => g.act('xray')}>
            <kbd>{keyName(keys.xray)}</kbd>X-Ray
          </button>
        </div>
      )}
      {replay && <ReplayControls back={back} />}
      {g.diagnostics && (
        <pre className="debug">
          {JSON.stringify(g.stage.stats())} {JSON.stringify(g.sim?.stats)} ·{' '}
          {Math.round((1000 * g.perfs.length) / g.perfs.reduce((a, b) => a + b, 0))} FPS
        </pre>
      )}
      {paused && !replay && (
        <div className={'pause ' + (lab ? 'partial' : '')}>
          <div className="pane stack">
            <h2>{g.network ? t('Матч продолжается', 'Live match') : t('Пауза', 'Paused')}</h2>
            <Go action={() => g.pause(false)}>{t('Продолжить', 'Resume')}</Go>
            {lab && (
              <button className="btn" onClick={() => g.step()}>
                <StepForward />
                {t('Один шаг', 'Single step')}
              </button>
            )}
            {!g.network && (
              <button className="btn" onClick={reset}>
                <RotateCcw />
                {t('Заново', 'Restart')}
              </button>
            )}
            <button className="btn" onClick={() => g.surrender()}>
              {lab ? t('Завершить', 'Finish') : t('Сдаться', 'Surrender')}
            </button>
            {!g.network && (
              <button className="btn" onClick={garage}>
                {t('Гараж', 'Garage')}
              </button>
            )}
            <button className="btn" onClick={back}>
              {t('Выйти', 'Exit')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
