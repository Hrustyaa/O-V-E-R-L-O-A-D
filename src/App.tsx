import { useEffect, useRef, useState } from 'react'
import type { Game } from './engine'
import type { Mode, RobotBlueprint, MatchConfig } from './shared'
import type { Options } from './input'
import { Menu, type Screen } from './ui/Menu'
import { Career } from './ui/Career'
import { GameContext, Go, useText, useGame } from './ui/Common'
import { Modes, Arenas, Cup, Online, rules, onlineEnabled, type Rules } from './ui/Setup'
import { Settings, Guide } from './ui/Settings'
import { Challenges } from './ui/Challenges'
import { Match } from './ui/Match'
import { Results } from './ui/Results'
import { Workshop } from './workshop/Workshop'
import { type Tab } from './workshop/context'
import { validate } from './workshop/graph'
import {
  useProfile,
  getProfile,
  setDemo,
  updateProfile,
  missingCost,
  needsRepair,
  repairCost,
  repair,
} from './workshop/profile'
import { latest, archive, type Recording } from './replay'
import { advance, settle, createMatch, official } from './competition'
import type { Link } from './network'

export function App({ game }: { game: Game }) {
  return (
    <GameContext.Provider value={game}>
      <Flow />
    </GameContext.Provider>
  )
}
function Flow() {
  const g = useGame(),
    t = useText(),
    p = useProfile()
  const [screen, setScreen] = useState<Screen>(
    onlineEnabled && new URLSearchParams(location.search).has('room') ? 'online' : 'menu',
  )
  const [mode, setMode] = useState<Mode>('duel'),
    [rule, update] = useState(rules('duel'))
  const [work, setWork] = useState<Tab>('garage'),
    [origin, from] = useState<Screen>('menu')
  const [continuation, carry] = useState(false)
  const [challenge, task] = useState(1),
    [wave, level] = useState(1)
  const [last, save] = useState<Recording>(),
    [compare, reference] = useState<Recording>(),
    [result, report] = useState<Recording>()
  const [reward, prize] = useState(0),
    [career, paid] = useState(false),
    [busy, wait] = useState(false),
    [status, info] = useState('')
  const [online, net] = useState(false),
    [notice, warn] = useState('')
  const [service, fix] = useState<{ price: number; start: () => void }>()
  const returnTo = useRef<Screen>('menu')
  const [, refresh] = useState(0)
  const demo = p.demo
  function change(o: Options) {
    g.options = g.input.options = g.sound.options = o
    g.sound.muted = !!o.muted
    document.documentElement.lang = o.lang
    try {
      localStorage.setItem('overload-1', JSON.stringify(o))
    } catch {
      warn(t('Настройки действуют до закрытия', 'Settings are temporary'))
    }
    refresh((n) => n + 1)
  }
  useEffect(() => {
    latest()
      .then(save)
      .catch(() => warn('IndexedDB · replay'))
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => warn(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.code !== 'Escape' || busy) return
      if (service) {
        fix(undefined)
        return
      }
      if (screen === 'play' || screen === 'workshop' || screen === 'replay') return
      if (['arenas', 'cup', 'challenges', 'online'].includes(screen)) go('modes')
      else if (screen !== 'menu') go('menu')
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  })
  function go(v: Screen) {
    if (v === 'online' && !onlineEnabled) v = 'modes'
    if (v !== 'result') {
      g.stop()
      g.sound.session(null)
    }
    fix(undefined)
    setScreen(v)
  }
  function shop(tab: Tab = 'garage', parent: Screen = 'menu') {
    from(parent)
    setWork(tab)
    fix(undefined)
    g.garage()
    setScreen('workshop')
  }
  function choose(m: Mode | 'online') {
    if (m === 'online') return onlineEnabled ? go('online') : undefined
    setMode(m)
    update(rules(m))
    level(1)
    carry(false)
    go(m === 'challenge' ? 'challenges' : m === 'tournament' ? 'cup' : 'arenas')
  }
  function begin(m: Mode, r: Rules, b: RobotBlueprint, n = 1, id?: number) {
    const profile = getProfile(),
      officialGame = official(m) && !profile.demo
    if (validate(b, ['lab', 'sandbox'].includes(m)).length || (officialGame && missingCost(profile, b))) {
      warn(t('Проверьте сборку и наличие деталей', 'Check assembly and stock'))
      shop()
      return
    }
    if (officialGame && needsRepair(profile, b)) {
      fix({ price: repairCost(profile, b), start: () => begin(m, r, getProfile().current, n, id) })
      return
    }
    if (m === 'lab' && g.mode === 'play' && g.config.mode === 'lab') reference(g.recording.record)
    const config = createMatch(m, r, b, profile, n, id)
    start(config, officialGame, n)
    setMode(m)
    update(r)
  }
  function start(config: MatchConfig, isCareer: boolean, n: number, link?: Link, i = 0) {
    if (link && g.network === link && g.config.id === config.id) return
    net(!!link)
    paid(isCareer)
    info('')
    prize(0)
    level(n)
    if (link)
      link.onStatus = (s) =>
        info(
          s === 'reconnect'
            ? t('Переподключение…', 'Reconnecting…')
            : s
              ? t('Нет соединения', 'Disconnected')
              : '',
        )
    g.start(config, i, link, last)
    g.sound.session(link ? 'net' : 'play', config)
    g.onFinish = async (record) => {
      const { config: c, frames } = record,
        final = frames.at(-1)!
      report(record)
      setScreen('result')
      if (c.mode === 'lab') reference(record)
      if (!['challenge', 'lab', 'sandbox'].includes(c.mode)) {
        save(record)
        archive(record).catch(() =>
          warn(t('Повтор доступен до выхода', 'Replay available this session only')),
        )
      }
      wait(true)
      try {
        if (isCareer) {
          const next = c.mode === 'tournament' ? await advance(getProfile(), c, final) : undefined
          let value = 0
          await updateProfile((d) => {
            value = settle(d, c, final, n, next)
          })
          prize(value)
        } else if (c.challenge && final.winner === 0)
          await updateProfile((d) => {
            if (!d.completed.includes(c.challenge!)) d.completed.push(c.challenge!)
          })
      } catch (e) {
        console.error(e)
        warn(t('Не удалось сохранить результат', 'Result could not be saved'))
      } finally {
        wait(false)
      }
    }
    setScreen('play')
  }
  function watch(r: Recording, to: Screen, kill = false) {
    returnTo.current = to
    g.replay(r, kill)
    g.sound.session('replay', r.config)
    setScreen('replay')
  }
  function garageFromMatch() {
    const m = g.config.mode
    carry(m === 'survival' && g.mode === 'finish' && g.frame.winner === 0 && wave < 5)
    if (m === 'lab') reference(g.recording.record)
    shop(
      'garage',
      m === 'challenge' ? 'challenges' : m === 'tournament' ? 'cup' : m === 'survival' ? 'arenas' : 'menu',
    )
  }
  function restart() {
    if (online) return go(onlineEnabled ? 'online' : 'menu')
    const c = g.config
    begin(c.mode, rule, career ? getProfile().current : c.robots[0], wave, c.challenge)
  }
  function runTask(id: number, b: RobotBlueprint) {
    task(id)
    begin('challenge', { ...rules('lab'), duration: 120 }, b, 1, id)
  }
  const won = result?.frames.at(-1)?.winner === 0
  const st = origin === 'challenges'
  const next =
    mode === 'challenge'
      ? () => go('challenges')
      : mode === 'tournament'
        ? () => go('cup')
        : mode === 'survival' && won && wave < 5
          ? () => begin('survival', rule, p.current, wave + 1)
          : undefined
  return (
    <>
      {screen === 'menu' && (
        <Menu
          go={go}
          open={(tab) => shop(tab)}
          quick={() => begin('duel', { ...rules('duel'), opponent: p.matches === 0 ? 3 : -1 }, p.current)}
          onMute={(muted) => change({ ...g.options, muted })}
          lang={() => change({ ...g.options, lang: g.options.lang === 'ru' ? 'en' : 'ru' })}
          last={!!last}
          replay={() => watch(last!, 'menu')}
        />
      )}
      {screen === 'workshop' && (
        <Workshop
          flashes={g.options.flashes}
          stage={g.stage}
          lang={g.options.lang}
          initial={work}
          onExit={() => go(origin)}
          onTest={(b) => (st ? runTask(challenge, b) : begin('lab', rules('lab'), b))}
          onFight={() =>
            go(
              origin === 'cup'
                ? 'cup'
                : origin === 'challenges'
                  ? 'challenges'
                  : origin === 'arenas'
                    ? 'arenas'
                    : 'modes',
            )
          }
          onVision={(v, x) => {
            g.vision = v
            g.xray = x
          }}
          onSound={g.sound.cue}
        />
      )}
      {screen === 'modes' && <Modes back={() => go('menu')} select={choose} />}
      {screen === 'arenas' && (
        <Arenas
          mode={mode}
          initial={rule}
          bp={p.current}
          back={() => go('modes')}
          garage={() => shop('garage', 'arenas')}
          go={(r, b) => begin(mode, r, b, mode === 'survival' && continuation ? Math.min(wave + 1, 5) : 1)}
        />
      )}
      {screen === 'settings' && <Settings back={() => go('menu')} apply={change} />}
      {screen === 'guide' && <Guide back={() => go('menu')} />}
      {screen === 'history' && (
        <Career back={() => go('menu')} last={last} watch={(record) => watch(record, 'history')} />
      )}
      {screen === 'challenges' && (
        <Challenges
          back={() => go('modes')}
          initial={challenge}
          onSelect={task}
          run={runTask}
          trace={last}
          replay={last ? () => watch(last, 'challenges') : undefined}
          edit={async (b) => {
            if (!demo) await setDemo(true)
            await updateProfile((d) => {
              d.current = b
            })
            shop('editor', 'challenges')
          }}
        />
      )}
      {screen === 'cup' && (
        <Cup
          back={() => go('modes')}
          garage={() => shop('garage', 'cup')}
          fight={() =>
            begin(
              'tournament',
              { ...rules('tournament'), arena: [1, 6, 16][(p.tournament?.rounds.length || 1) - 1] },
              p.current,
            )
          }
        />
      )}
      {screen === 'online' && onlineEnabled && (
        <Online
          back={() => go('modes')}
          start={(c, i, l) => {
            setMode(c.mode)
            start(c, false, 1, l, i)
          }}
        />
      )}
      {(screen === 'play' || screen === 'replay') && (
        <Match
          compare={compare}
          wave={wave}
          network={status}
          back={() => {
            if (screen === 'replay') {
              if (returnTo.current === 'result') {
                g.paused = false
                g.sound.session(null)
                g.input.reset()
                g.mode = 'finish'
                g.input.enabled = false
                g.vision = g.xray = false
                g.frame = result!.frames.at(-1)!
                g.tick = g.frame.tick
                g.stage.resetImpacts()
                g.prev = undefined
                g.focus = g.player
                g.camera = 'follow'
              }
              go(returnTo.current)
            } else go('menu')
          }}
          garage={garageFromMatch}
          reset={restart}
        />
      )}
      {screen === 'result' && result && (
        <Results
          record={result}
          reward={reward}
          career={career}
          back={() => go('menu')}
          garage={garageFromMatch}
          again={restart}
          next={next}
          watch={(kill) => watch(result, 'result', kill)}
        />
      )}
      {busy && <div className="pause">{t('Расчёт результатов…', 'Calculating results…')}</div>}
      {service && (
        <div className="pause">
          <div className="pane stack">
            <h2>{t('Требуется ремонт', 'Repair required')}</h2>
            <p>
              {t('Оторванные детали нужно вернуть на место.', 'Reattach the missing parts before competing.')}
            </p>
            <Go
              disabled={p.credits < service.price}
              action={async () => {
                await repair()
                fix(undefined)
                service.start()
              }}
            >
              {t('Ремонт', 'Repair')} · {service.price} CR
            </Go>
            <button className="btn" onClick={() => shop()}>
              {t('Гараж', 'Garage')}
            </button>
            <button className="btn" onClick={() => fix(undefined)}>
              {t('Назад', 'Back')}
            </button>
          </div>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </>
  )
}
