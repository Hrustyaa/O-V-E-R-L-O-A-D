import { Strike } from './Strike'
import { DamageReview } from './DamageReview'
import { compareDamage, damagedLink, reading } from './damageData'
import { analyzeStrike, offerReview } from './review'
import { useState, useMemo } from 'react'
import { Wrench, RotateCcw, Clapperboard, Play, Activity, ChevronsRight } from 'lucide-react'
import { timeline, type Recording } from '../replay'
import { arenas, parts } from '../content'
import { useText, useGame, Emblem, format, Go } from './Common'
import { useProfile, repairCost, repair } from '../workshop/profile'
import { DamageMap } from './Match'
import { challenges } from '../sim/challenges'
const reasons: Record<string, [string, string]> = {
  core: ['Ядро разрушено', 'Core destroyed'],
  ring: ['Вылет', 'Ring out'],
  surrender: ['Сдача', 'Surrender'],
  immobile: ['Обездвижен · 10 с', 'Immobile · 10 s'],
  impact: ['Удар', 'Impact'],
  contact: ['Контакт', 'Contact'],
  heat: ['Нагрев', 'Heat'],
  wear: ['Трение', 'Friction'],
  crush: ['Сдавливание', 'Compression'],
  detach: ['Отрыв', 'Detached'],
}
interface Props {
  record: Recording
  reward: number
  back: () => void
  again: () => void
  garage: () => void
  watch: (kill: boolean) => void
  next?: () => void
  career: boolean
}
export function Results({ record, reward, back, again, garage, watch, next, career }: Props) {
  const g = useGame(),
    t = useText(),
    p = useProfile(),
    [damage, details] = useState(false)
  const { frames, config: c, player } = record,
    f = frames.at(-1)!,
    me = f.robots[player],
    bp = c.robots[player]
  const [selection, select] = useState<string>()
  const pair = useMemo(() => compareDamage(record), [record])
  const own = useMemo(() => analyzeStrike(record, player), [record, player])
  const report = useMemo(
    () => (selection ? analyzeStrike(record, player, selection) : own),
    [record, player, selection, own],
  )
  const events = useMemo(
    () =>
      timeline(record)
        .flatMap((f) => f.events)
        .filter((e) => e.robot === player && e.kind !== 'landing'),
    [record, player],
  )
  const cost = repairCost(p, bp)
  const training = ['lab', 'sandbox'].includes(c.mode)
  const task = c.challenge && challenges[c.challenge - 1]
  const title = training
    ? t('Заезд завершён', 'Run complete')
    : f.winner === player
      ? task
        ? t('Зачёт', 'Passed')
        : t('Победа', 'Victory')
      : task
        ? t('Эксперимент', 'Experiment')
        : f.winner < 0 && me.out !== 'surrender'
          ? t('Ничья', 'Draw')
          : t('Поражение', 'Defeat')
  const opponent = f.robots.length === 2 ? 1 - player : undefined
  const reasonFor = (index: number) => {
    const bot = f.robots[index]
    if (!bot.out) return ''
    const cause = reasons[bot.out] ? t(...reasons[bot.out]) : bot.out
    return bot.out === 'immobile' && bot.energy <= 0 ? cause + t(' · нет питания', ' · no power') : cause
  }
  return (
    <div className="results">
      <div className="stack pane">
        <small>
          {arenas[c.arena].variant} · {format(f.tick / 60)}
        </small>
        <h1>
          {!damage && reward > 0 && <b className="orange">+{reward} CR</b>}
          {damage ? t('Повреждения', 'Damage') : title}
        </h1>
        {me.out ? (
          <p>{reasonFor(player)}</p>
        ) : !training && !task && opponent !== undefined && f.robots[opponent].out ? (
          <p>
            {c.robots[opponent].name} · {reasonFor(opponent)}
          </p>
        ) : !training && !task && f.tick >= c.duration * 60 && c.duration > 0 ? (
          <p>{t('Время вышло · по очкам', 'Time expired · on points')}</p>
        ) : null}
        {report && (!damage || selection) && (
          <>
            {damage && <small>{t('Ключевой эпизод · соседние кадры', 'Key event · adjacent keys')}</small>}
            <Strike info={report} advice={!damage} />
          </>
        )}
        {selection && !report && <p>{t('Причина не записана.', 'No recorded cause.')}</p>}
        {damage ? (
          <>
            <DamageMap record={record} />
            {pair.affected.length > 0 && (
              <small>{t('Итог · выберите деталь', 'Final · select a part')}</small>
            )}
            {pair.affected.map((instance) => {
              const { state: x, issue } = pair.after.readings.get(instance.id)!
              const link = issue === 'link' ? damagedLink(pair, x.id) : undefined
              return (
                <button
                  key={x.id}
                  className={'row inspect ' + (selection === x.id ? 'chosen' : '')}
                  data-id={x.id}
                  aria-pressed={selection === x.id}
                  onClick={(e) => {
                    if (selection !== x.id) e.currentTarget.parentElement?.scrollTo(0, 0)
                    select(selection === x.id ? undefined : x.id)
                  }}
                >
                  {x.id} · {parts[instance.type][g.options.lang]}{' '}
                  <b>
                    {career && repairCost(p, bp, x.id) > 0 && repairCost(p, bp, x.id) + ' CR · '}
                    {x.detached
                      ? t('Отрыв', 'Detached')
                      : link
                        ? t('Связь ', 'Link ') + reading(link.after)
                        : issue === 'failed'
                          ? t('Отказ', 'Failed')
                          : reading(x.hp)}
                  </b>
                </button>
              )
            })}
            {events.length === 0 && <p>{t('Удары не зафиксированы', 'No impacts recorded')}</p>}
            {events
              .slice()
              .reverse()
              .slice(0, 60)
              .map((e) => (
                <small key={e.id}>
                  {format(e.tick / 60)} · {e.part} · {reasons[e.kind] ? t(...reasons[e.kind]) : e.kind} ·{' '}
                  {e.impulse.toFixed()} N·s
                </small>
              ))}
          </>
        ) : (
          <>
            {f.robots
              .map((r, i) => ({ r, i }))
              .sort((a, b) => Number(b.i === f.winner) - Number(a.i === f.winner) || b.r.score - a.r.score)
              .map(({ r, i }) => (
                <div className={'seed ' + (i === player ? 'hot' : '')} key={i}>
                  <Emblem n={i} />
                  {c.robots[i].name} <b>{r.score.toFixed()}</b>
                </div>
              ))}
            {task && (
              <>
                <h3>{task[g.options.lang]}</h3>
                <b>{g.experiment?.progress}</b>
                <p>{t(...task.hint)}</p>
              </>
            )}
            <div className="row">
              {t('Пиковый удар', 'Peak impulse')}
              <b>{events.reduce((n, e) => Math.max(n, e.impulse), 0).toFixed()} N·s</b>
            </div>
            <div className="row">
              {t('Потеряно деталей', 'Parts lost')}
              <b>{me.parts.filter((x) => x.detached).length}</b>
            </div>
            {!next && !training && (
              <small>
                {t('Реванш · новый старт, состав может измениться', 'Rematch · new start, roster may change')}
              </small>
            )}
          </>
        )}
        {career && cost > 0 && (
          <button className="btn" onClick={() => repair()} disabled={p.credits < cost}>
            <Wrench />
            {t('Ремонт', 'Repair')} · {cost} CR
          </button>
        )}
      </div>
      {damage && (
        <DamageReview pair={pair} id={selection} key={selection ?? ''} reset={() => select(undefined)} />
      )}
      <div className="resultBtns actions">
        <button className="btn" onClick={back}>
          {t('Меню', 'Menu')}
        </button>
        <button
          className="btn"
          onClick={() => {
            offerReview(bp, report, g.options.lang)
            garage()
          }}
        >
          {t('Гараж', 'Garage')}
        </button>
        <button
          className="btn"
          aria-label={damage ? t('Итоги', 'Results') : t('Урон', 'Damage')}
          onClick={() => {
            if (damage) g.stage.match(c)
            select(undefined)
            details(!damage)
          }}
        >
          <Activity />
          {damage ? t('Итоги', 'Results') : t('Разобрать удар', 'Inspect damage')}
        </button>
        <button className="btn" onClick={() => watch(false)}>
          <Clapperboard />
          {t('Повтор', 'Replay')}
        </button>
        <button className="btn" onClick={() => watch(true)}>
          <Play />
          Kill Cam
        </button>
        {next ? (
          <Go action={next}>
            {task
              ? t('Задания', 'Challenges')
              : c.mode === 'tournament'
                ? t('Сетка', 'Bracket')
                : t('Дальше', 'Next')}
            <ChevronsRight />
          </Go>
        ) : (
          <button className="btn hot" onClick={again}>
            <RotateCcw />
            {training ? t('Ещё раз', 'Retry') : t('Реванш', 'Rematch')}
          </button>
        )}
      </div>
    </div>
  )
}
