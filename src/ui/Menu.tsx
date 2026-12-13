import {
  Swords,
  Warehouse,
  Gamepad2,
  ShoppingCart,
  Settings,
  Globe2,
  BookOpen,
  Clapperboard,
  History,
  Volume2,
  VolumeX,
  Maximize,
  ChevronRight,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { parts } from '../content'
import { Balance, Logo, useText, useGame } from './Common'
import { useProfile, useStorageStatus } from '../workshop/profile'
export type Screen =
  | 'menu'
  | 'workshop'
  | 'modes'
  | 'arenas'
  | 'challenges'
  | 'cup'
  | 'online'
  | 'settings'
  | 'guide'
  | 'history'
  | 'play'
  | 'result'
  | 'replay'
export function Menu({
  open,
  go,
  quick,
  last,
  replay,
  lang,
  onMute,
}: {
  open: (tab: 'garage' | 'shop') => void
  go: (s: Screen) => void
  quick: () => void
  last: boolean
  replay: () => void
  lang: () => void
  onMute: (muted: boolean) => void
}) {
  const t = useText(),
    p = useProfile(),
    game = useGame(),
    storage = useStorageStatus()
  const muted = game.sound.muted,
    [fullscreenDenied, denyFullscreen] = useState(false),
    [worker, setWorker] = useState<ServiceWorker>()
  useEffect(() => {
    const ready = (e: Event) => setWorker((e as CustomEvent).detail)
    window.addEventListener('cacheReady', ready)
    return () => window.removeEventListener('cacheReady', ready)
  }, [])
  const [live, setLive] = useState(false)
  const bp = p.current,
    weapon = bp.parts.find(
      (part) => ['rotor', 'weapon'].includes(parts[part.type].cat) || part.type === 'wedge',
    )
  const mass = bp.parts.reduce((m, part) => m + (part.wear?.detached ? 0 : parts[part.type].mass), 0)
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce), (max-aspect-ratio: 1/1)')
    const point = (event: PointerEvent) =>
      game.stage.displayPointer((event.clientX * 2) / innerWidth - 1, (event.clientY * 2) / innerHeight - 1)
    let id = 0
    const update = () => {
      cancelAnimationFrame(id)
      if (game.mode !== 'off') return
      if (motion.matches || !game.options.quality || !bp.parts.length) {
        game.stage.endDisplay()
        game.canvas.style.visibility = 'hidden'
        setLive(false)
        return
      }
      id = requestAnimationFrame(() => {
        if (game.mode !== 'off') return
        try {
          game.stage.displayRobot(bp)
          game.canvas.style.visibility = ''
          game.stage.draw(null, { quality: game.options.quality })
          setLive(true)
        } catch (err) {
          game.stage.endDisplay()
          game.canvas.style.visibility = 'hidden'
          setLive(false)
          console.warn('Static hangar', err)
        }
      })
    }
    update()
    motion.addEventListener('change', update)
    window.addEventListener('pointermove', point)
    return () => {
      cancelAnimationFrame(id)
      motion.removeEventListener('change', update)
      window.removeEventListener('pointermove', point)
      game.stage.endDisplay()
    }
  }, [game, bp, game.options.quality])
  const buttons = [
    { label: t('Быстрый бой', 'Quick fight'), Icon: Swords, act: quick },
    { label: t('Гараж', 'Garage'), Icon: Warehouse, act: () => open('garage') },
    { label: t('Режимы игры', 'Game modes'), Icon: Gamepad2, act: () => go('modes') },
    { label: t('Магазин', 'Shop'), Icon: ShoppingCart, act: () => open('shop') },
    { label: t('Настройки', 'Settings'), Icon: Settings, act: () => go('settings') },
  ]
  return (
    <div className={live ? 'menu live' : 'menu'}>
      <div className="hero" />
      <div className="sparks">
        {Array.from({ length: 14 }, (_, i) => (
          <i
            key={i}
            style={{
              left: 20 + ((i * 13) % 54) + '%',
              animationDelay: -i * 0.36 + 's',
              animationDuration: 2 + (i % 4) + 's',
            }}
          />
        ))}
      </div>
      <div className="tools">
        <Balance />
        <button onClick={lang}>
          <Globe2 />
          {game.options.lang.toUpperCase()}
        </button>
        <button aria-label={t('Звук', 'Audio')} aria-pressed={muted} onClick={() => onMute(!muted)}>
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          aria-label={t('Полный экран', 'Fullscreen')}
          disabled={!document.fullscreenEnabled || fullscreenDenied}
          title={
            !document.fullscreenEnabled || fullscreenDenied
              ? t('Полный экран недоступен в этом окне', 'Fullscreen unavailable in this window')
              : undefined
          }
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen()
              else await document.documentElement.requestFullscreen()
            } catch {
              denyFullscreen(true)
            }
          }}
        >
          <Maximize />
        </button>
      </div>
      <div className="brand">
        <Logo />
        <b>BUILD. FIGHT. BREAK. REBUILD.</b>
      </div>
      <nav className="main-nav">
        {buttons.map(({ label, Icon, act }, i) =>
          i === 0 ? (
            <button
              className="main-action quick"
              aria-label={label}
              aria-describedby="quick-note"
              key={i}
              onClick={act}
              autoFocus
            >
              <Icon strokeWidth={2.35} />
              <span className="quick-text">
                {label}
                <small id="quick-note">{t('Дуэль с ботом · сразу в бой', 'Duel vs bot · straight in')}</small>
              </span>
              <ChevronRight />
            </button>
          ) : (
            <button key={i} onClick={act}>
              <Icon strokeWidth={2.35} />
              {label}
            </button>
          ),
        )}
      </nav>
      {live && (
        <div className="machine-sign">
          <b>{bp.name}</b>
          <span>
            {mass.toFixed(0)} {t('кг', 'kg')}
            {weapon && !weapon.wear?.detached && <> · {parts[weapon.type][game.options.lang]}</>}
          </span>
        </div>
      )}
      <footer className="foot">
        <button onClick={() => go('guide')}>
          <BookOpen />
          {t('Справочник', 'Handbook')}
        </button>
        {last && (
          <button onClick={replay}>
            <Clapperboard />
            {t('Последний бой', 'Last match')}
          </button>
        )}
        {p.history.length > 0 && (
          <button onClick={() => go('history')}>
            <History />
            {t('Карьера', 'Career')}
          </button>
        )}
        {worker && (
          <button
            onClick={() => {
              if (worker.state === 'activated' || worker.state === 'redundant') return location.reload()
              navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
                once: true,
              })
              worker.postMessage('install')
            }}
          >
            {t('Обновить игру', 'Update game')}
          </button>
        )}
        {storage !== 'ok' && (
          <span>
            <TriangleAlert />
            {storage === 'backup'
              ? t('Резервная копия', 'Backup restored')
              : t('Нет записи на диск', 'Saves unavailable')}
          </span>
        )}
        <small>
          {!live && p.current.name} <em>///</em> {t('ПОБЕДЫ', 'WINS')} {p.wins} / {p.matches}
        </small>
      </footer>
    </div>
  )
}
