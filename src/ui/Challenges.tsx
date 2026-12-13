import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, CircleCheck, Clapperboard, Wrench } from 'lucide-react'
import { Board, Go, useGame, useText } from './Common'
import { challenges, setup } from '../sim/challenges'
import { parts, presets } from '../content'
import { useProfile } from '../workshop/profile'
import { analyze, extent, validate } from '../workshop/graph'
import type { RobotBlueprint } from '../shared'
import type { Recording } from '../replay'
import './challenges.css'

type Props = {
  back: () => void
  run: (id: number, bp: RobotBlueprint) => void
  edit: (bp: RobotBlueprint) => void
  replay?: () => void
  trace?: Recording
  onSelect?: (id: number) => void
  initial: number
}

function CrossSection({ robot }: { robot: RobotBlueprint }) {
  const a = analyze(robot)
  const cells = robot.parts
    .map((part) => ({ part, size: extent(part) }))
    .sort((a, b) => a.part.p[1] - b.part.p[1])
  const sx = Math.max(0.6, ...cells.map(({ part, size }) => Math.abs(part.p[0]) + size[0] / 2))
  const sz = Math.max(0.6, ...cells.map(({ part, size }) => Math.abs(part.p[2]) + size[2] / 2))
  const scale = 55 / Math.max(sx, sz)
  const x = a.com[0] * scale,
    z = a.com[2] * scale
  return (
    <svg className="trial-plan" viewBox="-68 -64 136 128" aria-hidden="true">
      <defs>
        <pattern id="tick-grid" width={0.25 * scale} height={0.25 * scale} patternUnits="userSpaceOnUse">
          <path
            d={'M0 ' + 0.25 * scale + 'V0H' + 0.25 * scale}
            stroke="#536d7d"
            fill="none"
            strokeWidth=".6"
          />
        </pattern>
      </defs>
      <rect x="-68" y="-64" width="136" height="128" fill="url(#tick-grid)" />
      <g stroke="#a5dcee" strokeWidth=".7" strokeLinejoin="bevel">
        {cells.map(({ part, size }) => {
          const [w, , d] = size.map((k) => k * scale)
          const kind = parts[part.type].cat
          const rotating = part.type === 'horizontal'
          const tint =
            part.type === 'weight'
              ? '#ffa134'
              : ['weapon', 'rotor', 'thrust'].includes(kind)
                ? '#e95925'
                : '#2a4659'
          return (
            <rect
              key={part.id}
              x={part.p[0] * scale - w / 2}
              y={part.p[2] * scale - d / 2}
              width={w}
              height={d}
              rx={rotating ? w / 2 : kind === 'wheel' ? 1 : 0}
              fill={tint}
              fillOpacity=".76"
            />
          )
        })}
      </g>
      <g transform={'translate(' + x + ' ' + z + ')'} fill="none" stroke="#fff" strokeWidth="1.2">
        <circle r="5" />
        <path d="M-8 0H8M0 -8V8" />
      </g>
    </svg>
  )
}

export function Challenges({ back, run, edit, replay, trace, initial, onSelect }: Props) {
  const t = useText(),
    game = useGame(),
    profile = useProfile()
  const [id, setId] = useState(challenges[initial - 1]?.id ?? 1)
  const [chosen, select] = useState(0)
  const [answer, pick] = useState('')
  const [note, show] = useState(false)
  const selected = useRef<HTMLButtonElement>(null)
  const mission = challenges[id - 1]
  const trial = game.experiment?.id === id ? game.experiment : undefined
  const first = useMemo(() => setup(id), [id])
  const variants = [first, profile.current, ...profile.saved, ...presets]
  const bp = variants[chosen] ?? first
  const a = analyze(bp)
  const invalid = !!validate(bp).length
  const evidence = useMemo(() => {
    if (id !== 18 || !trace) return
    return trace.frames
      .flatMap((f) => f.events)
      .reverse()
      .find((e) => e.kind === 'detach' && e.robot === trace.player)
  }, [trace, id])
  const candidates = trace?.config.robots[trace.player].parts
  const detective = id === 18 && !!trace
  const matched =
    !detective ||
    (!!evidence && answer === evidence.part && trace.frames[0].robots[trace.player].mass !== a.mass)
  const adjust = !!trial?.referenceReady && !trial.passed
  const compare =
    adjust && id === 1
      ? trial?.reference?.mass === analyze(presets[0]).mass
        ? 8
        : 0
      : adjust && id === 5
        ? (trial?.reference?.x ?? 1) < 0.8
          ? 6
          : 7
        : undefined
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
  }, [id])
  const selectMission = (n: number) => {
    setId(n)
    onSelect?.(n)
    select(0)
    pick('')
    show(false)
  }
  const names = [t('Задание', 'Starter'), t('В гараже', 'Current')]
  const title = (i: number) =>
    names[i] ?? (i - 2 < profile.saved.length ? t('Чертёж', 'Saved') : t('Серия', 'Factory'))
  return (
    <Board
      back={back}
      title={t('Инженерные испытания', 'Engineering challenges')}
      actions={
        <span className="trial-counter">
          <CircleCheck size={17} />
          {profile.completed.length} / 18
        </span>
      }
    >
      <div className="split trials">
        <nav className="stack trial-list" aria-label={t('Задания', 'Challenges')}>
          {challenges.map((m) => (
            <button
              key={m.id}
              aria-pressed={id === m.id}
              ref={id === m.id ? selected : undefined}
              className="trial-link"
              onClick={() => selectMission(m.id)}
            >
              <samp>{String(m.id).padStart(2, '0')}</samp>
              {t(m.ru, m.en)}
              {profile.completed.includes(m.id) && <Check size={20} />}
            </button>
          ))}
        </nav>
        <div className="pane trial-detail">
          <div className="trial-info">
            <h2>{t(mission.ru, mission.en)}</h2>
            <p className="trial-goal">{t(...mission.goal)}</p>
            {trial?.progress && (
              <div className="trial-reference">
                <span className="trial-reading">
                  {adjust ? t('Замер сохранён', 'Reference saved') : t('Последний замер', 'Last sample')} ·{' '}
                  {trial.progress}
                </span>
                {compare !== undefined && variants[chosen].id !== presets[compare].id && (
                  <button
                    className="trial-compare"
                    onClick={() => select(2 + profile.saved.length + compare)}
                  >
                    {t('Выбрать', 'Select')} {presets[compare].name}
                  </button>
                )}
              </div>
            )}
            {detective && (
              <div className="actions">
                {replay && (
                  <button onClick={replay} className="btn">
                    <Clapperboard />
                    {t('Повтор', 'Replay')}
                  </button>
                )}
                {evidence ? (
                  <select
                    aria-label={t('Последний отрыв', 'Last detachment')}
                    value={answer}
                    onChange={(e) => pick(e.target.value)}
                  >
                    <option value="">{t('Что оторвалось последним?', 'What detached last?')}</option>
                    {candidates?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id} · {t(parts[p.type].ru, parts[p.type].en)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>
                    {t(
                      'Нужна запись боя с отрывом детали.',
                      'A recorded match with a detachment is required.',
                    )}
                  </span>
                )}
                {answer && (
                  <span>
                    {answer !== evidence?.part
                      ? t('Проверьте повтор', 'Check the replay')
                      : matched
                        ? '✓'
                        : t('Измените массу', 'Change the mass')}
                  </span>
                )}
              </div>
            )}
            {id === 18 && !trace && replay && (
              <button onClick={replay} className="btn">
                <Clapperboard />
                {t('Повтор', 'Replay')}
              </button>
            )}
            <button className="trial-help" onClick={() => show(!note)} aria-expanded={note}>
              <BookOpen size={17} />
              {t('Подсказка', 'Hint')}
            </button>
            {note && <p>{t(...mission.hint)}</p>}
          </div>
          <div className="trial-machine">
            <CrossSection robot={bp} />
            <div>
              <label htmlFor="trial-bot">{t('Чертёж робота', 'Blueprint')}</label>
              <select id="trial-bot" value={chosen} onChange={(e) => select(+e.target.value)}>
                {variants.map((b, i) => (
                  <option key={i} value={i}>
                    {title(i)} · {b.name}
                  </option>
                ))}
              </select>
              <div className="trial-data">
                <span>
                  {a.mass} {t('кг', 'kg')}
                </span>
                <span>
                  {(a.power / 1000).toFixed(1)} {t('кВт', 'kW')}
                </span>
                <span>
                  {a.lift || a.drive} {t('Н', 'N')}
                </span>
              </div>
            </div>
          </div>
          <div className="actions">
            <button className="btn" onClick={() => edit(structuredClone(bp))}>
              <Wrench />
              {t('Изменить', 'Edit')}
            </button>
            <Go
              disabled={invalid || !matched || (id === 18 && !trace && !replay)}
              action={() => run(id, structuredClone(bp))}
            >
              {t('Начать испытание', 'Run trial')}
            </Go>
            {invalid && <span>{t('Проверьте сборку', 'Check build')}</span>}
            {id === 18 && !trace && !replay && (
              <span>{t('Сначала проведите бой.', 'Complete a battle first.')}</span>
            )}
          </div>
        </div>
      </div>
    </Board>
  )
}
