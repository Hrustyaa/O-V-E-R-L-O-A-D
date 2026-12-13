import { createContext, useContext, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Coins } from 'lucide-react'
import { useProfile } from '../workshop/profile'
import type { Game } from '../engine'
import type { Mode } from '../shared'
export const GameContext = createContext<Game>(null!)
export function useGame() {
  return useContext(GameContext)
}
export function useText() {
  const { options } = useGame()
  return (ru: string, en: string) => (options.lang === 'ru' ? ru : en)
}
export const labels: Record<Mode, [string, string]> = {
  duel: ['Дуэль', 'Duel'],
  ffa: ['Каждый за себя', 'Free for all'],
  challenge: ['Испытания', 'Challenges'],
  lab: ['Полигон', 'Test lab'],
  sandbox: ['Песочница', 'Sandbox'],
  survival: ['Выживание', 'Survival'],
  tournament: ['Турнир', 'Tournament'],
  showcase: ['Демонстрация', 'Showcase'],
}
export function Logo() {
  return <img className="wordmark" src="./art/wordmark.svg" alt="OVERLOAD" />
}
export function Balance() {
  const p = useProfile()
  return (
    <div className="balance">
      <Coins size={18} />
      {p.demo ? 'SHOWCASE' : p.credits.toLocaleString('ru') + ' CR'}
    </div>
  )
}
export function Board({
  back,
  title,
  children,
  art,
  actions,
}: {
  back: () => void
  title: string
  children: ReactNode
  art?: string
  actions?: ReactNode
}) {
  const t = useText()
  return (
    <div
      className="board"
      style={
        art
          ? { backgroundImage: 'linear-gradient(90deg,#080f16e8,#0c131b55 50%,#080e1650),url(' + art + ')' }
          : undefined
      }
    >
      <header className="bar">
        <button className="btn" onClick={back}>
          <ArrowLeft />
          {t('Назад', 'Back')}
        </button>
        <Logo />
        {actions}
        <Balance />
      </header>
      <section>
        <h1>{title}</h1>
        {children}
      </section>
    </div>
  )
}
export function Go({
  children,
  action,
  disabled = false,
}: {
  children: ReactNode
  action: () => void
  disabled?: boolean
}) {
  return (
    <button className="btn hot" disabled={disabled} onClick={action}>
      {children}
      <ChevronRight />
    </button>
  )
}
export const format = (s: number) =>
  [Math.floor(Math.max(0, s) / 60), Math.floor(Math.max(0, s) % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
export function Emblem({ n }: { n: number }) {
  const points = Array.from({ length: 5 + (n % 4) }, (_, j) => {
    const a = (Math.PI * 2 * j) / (5 + (n % 4))
    return [16 + Math.sin(a) * 14, 16 - Math.cos(a) * 14].join(',')
  }).join(' ')
  return (
    <svg width="27" height="27" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <polygon points={points} />
      <path
        transform={'rotate(' + n * 45 + ' 16 16)'}
        d={
          [
            'M9 17l7-7 7 7M10 23l6-6 6 6',
            'M10 11h11l-9 9h10',
            'M16 7v16m-6-12 6 6 6-6',
            'M11 10l10 12M10 21l12-11',
          ][n % 4]
        }
      />
    </svg>
  )
}
