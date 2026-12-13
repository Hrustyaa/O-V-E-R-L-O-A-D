import { useEffect, useState } from 'react'
import {
  Crosshair,
  Users,
  Trophy,
  Wifi,
  FlaskConical,
  Boxes,
  Lightbulb,
  Crown,
  ChevronsRight,
  Play,
  Check,
  Copy,
} from 'lucide-react'
import { arenas, presets } from '../content'
import { Board, Go, labels, useText, useGame, Emblem } from './Common'
import { useProfile, updateProfile, setDemo, repairCost, repair } from '../workshop/profile'
import type { Mode, RobotBlueprint, MatchConfig } from '../shared'
import { Link, defaultServer } from '../network'
import type { Lobby } from '../protocol'
import type { Screen } from './Menu'

export type Rules = {
  arena: number
  duration: number
  difficulty: number
  count: number
  opponent: number
  gravity?: number
  grip?: number
  wind?: number
}
/**
 * Конкурсный Web-профиль: статический хост без сервера комнат.
 * Онлайн доступен в dev, в сборке с VITE_ONLINE=1 и в десктоп-версии (Electron preload).
 * Сетевой код остаётся в сборке, закрыт только вход в него.
 */
export const onlineEnabled: boolean =
  import.meta.env.DEV ||
  import.meta.env.VITE_ONLINE === '1' ||
  (typeof window !== 'undefined' && 'overloadDesktop' in window)
export function rules(mode: Mode): Rules {
  return {
    arena: ['lab', 'sandbox'].includes(mode) ? 0 : 1,
    duration: mode === 'ffa' ? 240 : mode === 'lab' || mode === 'sandbox' ? 0 : 180,
    difficulty: 1,
    count: mode === 'ffa' || mode === 'showcase' ? 4 : mode === 'lab' ? 1 : 2,
    opponent: -1,
  }
}
const choices = [
  [
    'duel',
    Crosshair,
    'Один на один. Сломайте привод противника или выиграйте по очкам.',
    'Face one rival. Disable their drive or win on points.',
  ],
  [
    'ffa',
    Users,
    'Четыре машины. Одна арена. Последний на ходу забирает победу.',
    'Four machines. Last one moving takes the win.',
  ],
  [
    'survival',
    ChevronsRight,
    'Пять волн с растущей сложностью. Между заездами доступен ремонт.',
    'Five waves of rising difficulty. Repair between waves.',
  ],
  [
    'tournament',
    Trophy,
    'Восемь участников. Три победы до кубка и бонуса 1 000 CR.',
    'Eight contenders. Win three rounds for the cup and 1,000 CR.',
  ],
  [
    'online',
    Wifi,
    'Комната на 2–4 пилотов. Полный каталог, единый лимит массы и цены.',
    'A room for 2–4 pilots. Full catalogue with equal budget and mass limits.',
  ],
  [
    'lab',
    FlaskConical,
    'Разгон, торможение и краш-тесты. Сравните телеметрию двух заездов.',
    'Speed, braking and crash tests. Compare telemetry between runs.',
  ],
  [
    'sandbox',
    Boxes,
    'Свободная сборка, до 144 деталей. Задайте ветер, сцепление и гравитацию.',
    'Build freely with up to 144 parts. Change wind, grip and gravity.',
  ],
  [
    'challenge',
    Lightbulb,
    '18 инженерных задач с измеримым результатом.',
    '18 engineering challenges with measurable objectives.',
  ],
  [
    'showcase',
    Crown,
    'Все машины и детали открыты. Карьера сохраняется отдельно.',
    'All machines and parts unlocked. Career is kept separate.',
  ],
] as const
export function Modes({ back, select }: { back: () => void; select: (m: Mode | 'online') => void }) {
  const t = useText(),
    [i, pick] = useState(1),
    p = useProfile()
  const action = async (m: Mode | 'online') => {
    if (m === 'online' && !onlineEnabled) return
    if (m === 'showcase' || m === 'sandbox') await setDemo(true)
    if (m === 'tournament' || m === 'survival') await setDemo(false)
    select(m)
  }
  const title = (m: Mode | 'online') => (m === 'online' ? t('Сетевая игра', 'Online') : t(...labels[m]))
  const offline = (m: Mode | 'online') => m === 'online' && !onlineEnabled
  const desktopOnly = t('Онлайн — в десктоп-версии', 'Online — in the desktop version')
  return (
    <Board
      title={t('Режимы игры', 'Game modes')}
      back={back}
      art={'./art/arena' + [1, 4, 5, 1, 3, 2, 5, 2, 3][i] + '.webp'}
      actions={
        <button className="btn" onClick={() => setDemo(!p.demo)}>
          {p.demo ? t('В карьеру', 'Return to career') : t('Открыть все детали', 'Unlock all parts')}
        </button>
      }
    >
      <div className="split">
        <nav className="stack">
          {choices.map(([m, Icon], j) => (
            <button
              key={m}
              onMouseEnter={() => pick(j)}
              onFocus={() => pick(j)}
              onClick={() => action(m)}
              aria-disabled={offline(m) || undefined}
              title={offline(m) ? desktopOnly : undefined}
              className={'btn pick ' + (offline(m) ? 'locked' : j === i ? 'hot' : '')}
            >
              <Icon />
              {title(m)}
              {offline(m) && <small className="lock-note">{desktopOnly}</small>}
            </button>
          ))}
        </nav>
        <div className="pane end">
          <h2>{title(choices[i][0])}</h2>
          <p>{t(choices[i][2], choices[i][3])}</p>
          {offline(choices[i][0]) && <p className="lock-note">{desktopOnly}</p>}
          <Go disabled={offline(choices[i][0])} action={() => action(choices[i][0])}>
            {t('Выбрать', 'Select')}
          </Go>
        </div>
      </div>
    </Board>
  )
}
export function RobotSelect({ bp, set }: { bp: RobotBlueprint; set: (bp: RobotBlueprint) => void }) {
  const p = useProfile(),
    t = useText(),
    list = [p.current, ...p.saved, ...presets]
  // A modified current robot can retain the preset's name and ID.
  // Prefer the actual selected object until the list is rebuilt.
  const selected = list.indexOf(bp)
  return (
    <label className="row">
      {t('Машина', 'Machine')}
      <select
        value={
          selected >= 0
            ? selected
            : Math.max(
                0,
                list.findIndex((x) => x.id === bp.id && x.name === bp.name),
              )
        }
        onChange={(e) => set(list[+e.target.value])}
      >
        {list.map((x, i) => (
          <option key={i} value={i}>
            {i === 0 ? '★ ' : ''}
            {x.name}
          </option>
        ))}
      </select>
    </label>
  )
}
export function RulePanel({ value, set, mode }: { value: Rules; set: (r: Rules) => void; mode: Mode }) {
  const t = useText()
  const free = mode === 'sandbox' || mode === 'lab'
  return (
    <>
      {mode !== 'lab' && (
        <label className="row">
          {t('Раунд', 'Round')}
          <select value={value.duration} onChange={(e) => set({ ...value, duration: +e.target.value })}>
            {[...(free ? [0] : []), 30, 60, 90, 120, 180, 240].map((n) => (
              <option key={n} value={n}>
                {n ? n + ' s' : '∞'}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode !== 'lab' && (
        <label className="row">
          {t('Боты', 'Bots')}
          <select value={value.difficulty} onChange={(e) => set({ ...value, difficulty: +e.target.value })}>
            {[t('Новичок', 'Rookie'), t('Профи', 'Pro'), t('Эксперт', 'Expert')].map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === 'sandbox' && (
        <label className="row">
          {t('Участники', 'Players')}
          <select value={value.count} onChange={(e) => set({ ...value, count: +e.target.value })}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {['duel', 'sandbox'].includes(mode) && (
        <label className="row">
          {t('Соперник', 'Opponent')}
          <select value={value.opponent} onChange={(e) => set({ ...value, opponent: +e.target.value })}>
            <option value={-1}>{t('Случайный', 'Random')}</option>
            {presets.map((bp, i) => (
              <option key={bp.id} value={i}>
                {bp.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {free &&
        (
          [
            ['gravity', 'g · m/s²', [0.35, 1.62, 4, 9.81, 16]],
            ['grip', 'μ', [0.04, 0.15, 0.4, 0.8, 1.5]],
            ['wind', t('Ветер · м/с', 'Wind · m/s'), [-25, -10, 0, 10, 25]],
          ] as const
        ).map(([k, l, values]) => (
          <label key={k} className="row">
            {l}
            <select
              value={value[k] ?? ''}
              onChange={(e) => set({ ...value, [k]: e.target.value === '' ? undefined : +e.target.value })}
            >
              <option value="">{t('По арене', 'Arena')}</option>
              {values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
    </>
  )
}
export function Arenas({
  mode,
  initial,
  bp,
  back,
  go,
  garage,
}: {
  mode: Mode
  initial: Rules
  bp: RobotBlueprint
  back: () => void
  go: (r: Rules, b: RobotBlueprint) => void
  garage: () => void
}) {
  const t = useText(),
    g = useGame(),
    profile = useProfile()
  const [r, set] = useState(initial),
    [bot, pick] = useState(bp)
  const a = arenas[r.arena]
  return (
    <Board
      title={t(...labels[mode])}
      back={back}
      art={a.family ? './art/arena' + a.family + '.webp' : undefined}
      actions={
        <button className="btn" onClick={garage}>
          {t('Гараж', 'Garage')}
        </button>
      }
    >
      <div className="locations">
        {(mode === 'lab' ? [0] : mode === 'sandbox' ? [0, 1, 6, 11, 16, 21] : [1, 6, 11, 16, 21]).map((n) => (
          <button
            key={n}
            className={a.family === arenas[n].family ? 'selected' : ''}
            onClick={() => set({ ...r, arena: n })}
          >
            {n > 0 && <img src={'./art/arena' + arenas[n].family + '.webp'} />}
            <span>{arenas[n].name}</span>
          </button>
        ))}
      </div>
      <div className="split">
        <div className="stack">
          {arenas
            .filter((x) => x.family === a.family)
            .map((x) => (
              <button
                key={x.id}
                className={'btn pick ' + (a.id === x.id ? 'hot' : '')}
                onClick={() => set({ ...r, arena: x.id })}
              >
                <small>{String(x.id).padStart(2, '0')}</small>
                {x.variant}
              </button>
            ))}
          <p>{a[g.options.lang]}</p>
          <small>
            {t(
              'Очки за урон, нокаут +35, помощь +10. Движение +0,5/с, в центре ещё +1/с.',
              'Damage scores points, KO +35, assist +10. Driving +0.5/s, centre bonus +1/s.',
            )}
          </small>
        </div>
        <div className="pane stack side">
          {profile.demo || mode === 'lab' ? <RobotSelect bp={bot} set={pick} /> : <h2>{bot.name}</h2>}
          <RulePanel mode={mode} value={r} set={set} />
          <Go action={() => go(r, bot)}>{t('Старт', 'Start')}</Go>
        </div>
      </div>
    </Board>
  )
}
export function Cup({ back, garage, fight }: { back: () => void; garage: () => void; fight: () => void }) {
  const t = useText(),
    p = useProfile(),
    cup = p.tournament
  const reset = () =>
    updateProfile((p) => {
      p.tournament = { rounds: [[-1, 0, 2, 3, 4, 6, 8, 9]], won: false, finished: false }
    })
  const price = repairCost(p)
  return (
    <Board back={back} title={t('Турнир', 'Tournament')}>
      <div className="bracket">
        {[8, 4, 2, 1].map((count, i) => (
          <div key={i}>
            <small>
              {
                [
                  t('Четвертьфинал', 'Quarter-finals'),
                  t('Полуфинал', 'Semi-finals'),
                  t('Финал', 'Final'),
                  t('Чемпион', 'Champion'),
                ][i]
              }
            </small>
            <div className="ladder">
              {Array.from({ length: count }, (_, j) => {
                const n = (cup?.rounds ?? [[-1, 0, 2, 3, 4, 6, 8, 9]])[i]?.[j]
                return (
                  <div className="ladder-slot" key={j}>
                    <div className={'seed ' + (n === undefined ? 'vacant' : n < 0 ? 'hot' : '')}>
                      {n === undefined ? (
                        <span>—</span>
                      ) : (
                        <>
                          <Emblem n={n + 1} />
                          {n < 0 ? p.current.name : presets[n].name}
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="actions">
        {cup?.finished && <h2>{cup.won ? t('Кубок ваш', 'Cup secured') : t('Выбывание', 'Eliminated')}</h2>}
        {!cup || cup.finished ? (
          <Go action={reset}>{t('Новый турнир', 'New cup')}</Go>
        ) : (
          <Go action={fight}>{t('Следующий раунд', 'Next round')}</Go>
        )}
        <button className="btn" onClick={garage}>
          {t('Гараж', 'Garage')}
        </button>
        {price > 0 && (
          <button className="btn" disabled={price > p.credits} onClick={() => repair()}>
            {t('Ремонт', 'Repair')} · {price} CR
          </button>
        )}
      </div>
    </Board>
  )
}
const states: Record<string, [string, string]> = {
  ready: ['Дождитесь готовности всех игроков', 'Waiting for everyone to ready up'],
  version: ['Версии клиента и сервера различаются', 'Version mismatch'],
  room: ['Комната не найдена', 'Room not found'],
  connecting: ['Подключение…', 'Connecting…'],
  offline: ['Сервер недоступен', 'Server unavailable'],
  expired: ['Сессия истекла', 'Session expired'],
  full: ['Комната занята', 'Room full'],
  blueprint: ['Проверьте чертёж', 'Invalid blueprint'],
  invalid: ['Проверьте данные', 'Invalid data'],
  reconnect: ['Переподключение…', 'Reconnecting…'],
}
export function Online({
  back,
  start,
}: {
  back: () => void
  start: (config: MatchConfig, player: number, link: Link) => void
}) {
  const t = useText(),
    p = useProfile()
  const [bp, pick] = useState(p.current),
    [code, change] = useState(new URLSearchParams(location.search).get('room') || '')
  const [url, setUrl] = useState(defaultServer()),
    [lobby, setLobby] = useState<Lobby>(),
    [state, status] = useState('')
  const [mode, choose] = useState<'duel' | 'ffa'>('duel'),
    [r, set] = useState(rules('duel')),
    [bots, fill] = useState(true)
  const [link] = useState(() => new Link()),
    [copied, copy] = useState(false)
  useEffect(() => {
    let playing = false
    link.onRoom = setLobby
    link.onStatus = status
    link.onStart = (c, i) => {
      playing = true
      start(c, i, link)
    }
    return () => {
      if (!playing) link.close()
    }
  }, [link])
  function join(create: boolean) {
    link.close()
    link.join(url, bp, create ? '' : code.trim().toUpperCase(), {
      mode,
      arena: r.arena,
      duration: r.duration,
      bots,
    })
  }
  return (
    <Board back={back} title={t('Сетевая игра', 'Online')}>
      <div className="split">
        {!lobby ? (
          <>
            <div className="pane stack">
              <RobotSelect bp={bp} set={pick} />
              <label className="row">
                {t('Сервер', 'Server')}
                <input value={url} onChange={(e) => setUrl(e.target.value)} />
              </label>
              <label className="row">
                {t('Код', 'Code')}
                <input maxLength={6} value={code} onChange={(e) => change(e.target.value.toUpperCase())} />
              </label>
              <Go disabled={!code || state === 'connecting'} action={() => join(false)}>
                {t('Подключиться', 'Join')}
              </Go>
              <small>
                {t(
                  'До 500 кг, 25 000 CR и 96 деталей. Обрыв связи дольше 20 с передаёт управление боту.',
                  'Up to 500 kg, 25,000 CR and 96 parts. A bot takes over after 20 s offline.',
                )}
              </small>
            </div>
            <div className="pane stack side">
              <h2>{t('Своя комната', 'Host room')}</h2>
              <label className="row">
                {t('Режим', 'Mode')}
                <select
                  value={mode}
                  onChange={(e) => {
                    const m = e.target.value as typeof mode
                    choose(m)
                    set(rules(m))
                  }}
                >
                  <option value="duel">Duel</option>
                  <option value="ffa">FFA</option>
                </select>
              </label>
              <label className="row">
                {t('Арена', 'Arena')}
                <select value={r.arena} onChange={(e) => set({ ...r, arena: +e.target.value })}>
                  {arenas.slice(1).map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.variant}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row">
                {t('Раунд', 'Round')}
                <select value={r.duration} onChange={(e) => set({ ...r, duration: +e.target.value })}>
                  {[30, 60, 90, 120, 180, 240].map((n) => (
                    <option key={n} value={n}>
                      {n} s
                    </option>
                  ))}
                </select>
              </label>
              <label className="row">
                {t('Заполнить ботами', 'Fill with bots')}
                <input type="checkbox" checked={bots} onChange={() => fill(!bots)} />
              </label>
              <Go action={() => join(true)} disabled={state === 'connecting'}>
                {t('Создать', 'Create')}
              </Go>
            </div>
          </>
        ) : (
          <div className="pane stack">
            <button
              className="btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    location.origin + location.pathname + '?room=' + lobby.code,
                  )
                  copy(true)
                } catch {
                  window.prompt(t('Код комнаты', 'Room code'), lobby.code)
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              <strong>{lobby.code}</strong>
            </button>
            <p>
              {lobby.rules.mode.toUpperCase()} · {arenas[lobby.rules.arena].variant} · {lobby.rules.duration}s
            </p>
            {lobby.players.map((x, i) => (
              <div key={i} className="row">
                {x.name} {i === lobby.index ? ' ●' : ''}
                {!x.connected ? '×' : x.ready ? <Check /> : '…'}
              </div>
            ))}
            <button className="btn" onClick={() => link.send({ type: 'ready' })}>
              {lobby.players[lobby.index]?.ready ? t('Отменить готовность', 'Unready') : t('Готов', 'Ready')}
            </button>
            {lobby.index === 0 && (
              <button className="btn hot" onClick={() => link.send({ type: 'start' })}>
                <Play />
                {t('Начать матч', 'Start match')}
              </button>
            )}
          </div>
        )}
      </div>
      {state && <div className="toast">{t(...(states[state] ?? states.invalid))}</div>}
    </Board>
  )
}
