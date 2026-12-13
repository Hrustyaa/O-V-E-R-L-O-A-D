import { Clapperboard, Trophy } from 'lucide-react'
import type { Recording } from '../replay'
import { useProfile } from '../workshop/profile'
import { Board, useText } from './Common'
export function Career({
  back,
  last,
  watch,
}: {
  back: () => void
  last?: Recording
  watch: (r: Recording) => void
}) {
  const p = useProfile(),
    t = useText()
  return (
    <Board title={t('Карьера', 'Career')} back={back} art="./art/arena1.webp">
      <div className="split">
        <div className="stack">
          <h2>{p.current.name}</h2>
          <div className="row">
            {t('Завершено боёв', 'Matches played')}
            <b>{p.matches}</b>
          </div>
          <div className="row">
            {t('Победы', 'Wins')}
            <b>{p.wins}</b>
          </div>
          <div className="row">
            {t('Испытания', 'Challenges')}
            <b>{p.completed.length} / 18</b>
          </div>
          <div className="row">
            {t('Бесплатные контейнеры', 'Free crates')}
            <b>{p.freeCases}</b>
          </div>
          <p>{t('Хранятся результаты последних 64 боёв карьеры.', 'The last 64 career results are kept.')}</p>
        </div>
        <div className="pane stack career-log">
          {p.history.map((h, i) => (
            <div className="row" key={h.id}>
              <small>#{p.matches - i}</small>
              {h.won && <Trophy className="orange" aria-label={t('Победа', 'Victory')} />}
              <b>{h.robot}</b>
              <span>
                {h.score} {t('очк.', 'pts')}
              </span>
              <strong className="orange">+{h.reward} CR</strong>
              {last?.config.id === h.id && (
                <button className="btn" onClick={() => watch(last)}>
                  <Clapperboard />
                  {t('Повтор', 'Replay')}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </Board>
  )
}
