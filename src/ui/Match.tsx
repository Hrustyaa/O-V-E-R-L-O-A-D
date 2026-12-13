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
import { speedOf, rpmOf, sample, exportData, type Recording } from '../replay'
import { extent } from '../workshop/graph'

function weaponInfo(bp: RobotBlueprint, robot: RobotRuntime) {
  const i = bp.parts.findIndex((p) => ['weapon', 'rotor'].includes(parts[p.type].cat))
  if (i < 0) return null
  const part = robot.parts[i]
  return {
    type: bp.parts[i].type,
    active: part.active,
    off: part.detached || part.function < 0.05 || robot.energy <= 0,
  }
}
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
  const points = a.slice(-120).map((f) => sample(f, index)),
    other =
      b
        ?.slice(0, Math.min(a.length, b.length))
        .slice(-120)
        .map((f) => sample(f)) ?? []
  return (
    <div className="graphs">
      {labels.map((l, i) => {
        const chart = (p: number[][]) =>
          p.map((v, j) => [(j / 119) * 160, 27 - (v[i + 1] * 25) / max].join(',')).join(' ')
        const max = Math.max(0.01, ...[...points, ...other].map((p) => p[i + 1]))
        return (
          <div key={l}>
            <div>
              {l} <b>{points.at(-1)?.[i + 1].toFixed(1)}</b>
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
function Metrics() {
  const g = useGame(),
    t = useText(),
    bot = g.frame.robots[g.focus],
    bp = g.config.robots[g.focus]
  const [selection, choose] = useState(0)
  const module = bp.parts[selection] ?? bp.parts[0],
    r = bot.parts.find((p) => p.id === module.id)!
  const toggle = (k: keyof typeof g.stage.vectors) => {
    g.stage.vectors[k] = !g.stage.vectors[k]
    g.onUpdate()
  }
  const broken = bot.connections.filter((c) => (c.a === r.id || c.b === r.id) && c.health <= 0)
  return (
    <div className="metrics glass">
      <h3>
        {g.vision ? 'Physics Vision' : ''}
        {g.vision && g.xray ? ' + ' : ''}
        {g.xray ? 'X-Ray' : ''}
      </h3>
      <div>
        {bot.mass.toFixed(1)} kg · g {g.frame.gravity.toFixed(2)} m/s²
      </div>
      <div>COM {bot.com.map((n) => n.toFixed(2)).join(' / ')} m</div>
      {g.vision && (
        <>
          <button
            className="layer blue"
            aria-pressed={g.stage.vectors.velocity}
            onClick={() => toggle('velocity')}
          >
            ↗ 1 m ↔ 5 m/s
          </button>
          <button
            className="layer orange"
            aria-pressed={g.stage.vectors.forces}
            onClick={() => toggle('forces')}
          >
            ↗ 1 m ↔ 1 kN
          </button>
          <button
            className="layer red"
            aria-pressed={g.stage.vectors.impacts}
            onClick={() => toggle('impacts')}
          >
            ↗ 1 m ↔ 250 N·s
          </button>
        </>
      )}
      <select
        value={selection}
        aria-label={t('Деталь', 'Part')}
        onChange={(e) => {
          choose(+e.target.value)
          e.currentTarget.blur()
        }}
      >
        {bp.parts.map((p, i) => (
          <option key={p.id} value={i}>
            {p.id} {parts[p.type][g.options.lang]}
          </option>
        ))}
      </select>
      <div>
        {Math.round(100 * r.hp)}% · {r.temp.toFixed(0)}°C · {r.rpm.toFixed(0)} RPM
      </div>
      <div>
        {t('Опора', 'Load')} {r.load.toFixed()} N · {t('Тяга', 'Thrust')} {r.thrust.toFixed()} N
      </div>
      <p>
        {r.detached
          ? t('Отрыв', 'Detached')
          : !r.function
            ? t('Отказ', 'Failed')
            : !bot.energy
              ? t('Нет питания', 'No power')
              : r.active
                ? t('Активна', 'Active')
                : t('Ожидание', 'Idle')}{' '}
        · {Math.round(100 * r.function)}%
      </p>
      {g.xray && (
        <div className="blue">
          {t('Питание', 'Power')} {(bot.power / 1000).toFixed(1)} kW ·{' '}
          {bp.parts
            .filter(
              (part, i) =>
                parts[part.type].cat === 'battery' && !bot.parts[i].detached && bot.parts[i].function > 0,
            )
            .map((p) => p.id)
            .join(' ') || '—'}
        </div>
      )}
      {broken.map((c) => (
        <div key={c.id} className="red">
          × {c.id}
        </div>
      ))}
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
        onChange={(e) => {
          g.tick = +e.target.value
          g.pause(true)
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
            if (g.tick >= a.at(-1)!.tick) g.tick = a[0].tick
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
              g.rate = speed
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
  const lost = g.recording?.recent
    .flatMap((f) => f.events)
    .reverse()
    .find((e) => e.kind === 'detach' && e.robot === player && g.tick - e.tick < 112)
  const lostPart = lost && c.robots[player].parts.find((p) => p.id === lost.part)
  const affected = weaponInfo(bp, me)
  const weapon = bp.parts.find((x) => ['weapon', 'rotor'].includes(parts[x.type].cat))
  const spectate = !replay && !!f.robots[player].out
  return (
    <div className="match">
      {choice !== undefined && !g.xray && !g.vision && !paused && <Target index={choice} />}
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
              {compare && <small className="orange">B · {compare.config.robots[0].name}</small>}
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
      {(g.vision || g.xray) && <Metrics />}
      <div className={'vitals glass ' + (replay ? 'raised' : '')}>
        <Layout bp={bp} bot={me} />
        <div>
          <b>{bp.name}</b> {loss > 0 && <span className="red">−{loss}</span>}
          <div className="meter">
            <BatteryCharging />
            <i>
              <s style={{ width: Math.min(100, (100 * me.energy) / (me.capacity || 1)) + '%' }} />
            </i>
            {Math.round(me.energy / 1000)} kJ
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
          {rpmOf(f, focus).toFixed(0)} RPM {flyer && ' · ' + me.p[1].toFixed(1) + ' m'}
        </div>
      </div>
      {lostPart && !replay && (
        <div className="lost">
          {t('Отрыв', 'Detached')} · {parts[lostPart.type][g.options.lang]}
        </div>
      )}
      {g.tick > 55 && affected && (
        <div className="mechanism">
          {parts[affected.type][g.options.lang]} ·{' '}
          {affected.off ? t('ОТКАЗ', 'OFF') : affected.active ? t('АКТИВНО', 'ON') : keyName(keys.primary)}
        </div>
      )}
      {network && <div className="toast">{network}</div>}
      {hit && g.tick - hit.tick < 55 && g.tick >= hit.tick && hit.impulse > 30 && (
        <div className="impact">
          {Math.round(hit.impulse)} N·s {hit.kind === 'detach' ? '// ' + hit.part : ''}
        </div>
      )}
      {g.delay > 0 && <div className="countdown">{Math.ceil(g.delay)}</div>}
      {me.immobilized > 1 && !me.out && (
        <div className="danger">
          {t('Нет тяги', 'Drive lost')} · {Math.ceil(10 - me.immobilized)} s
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
