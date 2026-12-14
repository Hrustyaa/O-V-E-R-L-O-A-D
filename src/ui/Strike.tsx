import { useGame, useText } from './Common'
import { percentage, explain, type Analysis } from './review'
import './review.css'

export function Strike({ info, advice = false }: { info: Analysis; advice?: boolean }) {
  const g = useGame(),
    t = useText(),
    { event: e, before, after, link, contact, lost } = info
  const note = explain(info, g.options.lang)
  return (
    <div className="strike">
      <strong>
        {lost ? t('Отрыв', 'Detached') : contact ? t('Контакт', 'Contact') : t('Урон', 'Damage')} · {e.part} /{' '}
        {info.def[g.options.lang]}
      </strong>
      <div>
        {(e.tick / 60).toFixed(2)} {t('с', 's')}
        <b>
          {contact
            ? contact.impulse.toFixed() + ' ' + t('Н·с', 'N·s')
            : t('Нет данных контакта', 'No contact data')}
        </b>
      </div>
      <div>
        {t('Оболочка', 'Shell')}
        <b>
          {percentage(before?.state.hp)} → {percentage(after?.state.hp)}
        </b>
      </div>
      {link && (
        <div>
          {t('Связь', 'Link')} {link.id}
          <b>
            {percentage(link.old)} → {percentage(link.health)}
          </b>
        </div>
      )}
      {(!before || !after) && <span>{t('— нет замера', '— no reading')}</span>}
      <p>{note.finding}</p>
      {info.simultaneous.length > 0 && (
        <span>
          {t('Также отделились', 'Also detached')} · {info.simultaneous.join(', ')}
        </span>
      )}
      {advice && <span>{note.advice}</span>}
    </div>
  )
}
export function FocusStrike({ info }: { info: Analysis }) {
  const g = useGame(),
    t = useText()
  const { event, contact, before, after } = info
  const point = contact && Math.abs(g.tick - event.tick) < 12 ? g.stage.project(contact.p) : undefined
  return (
    <>
      {point?.visible && <div className="strike-point" style={{ left: point.x, top: point.y }} />}
      <aside className="strike-focus">
        <header>Kill Cam · {g.config.robots[event.robot].name}</header>
        <Strike info={info} />
        <footer>
          {[
            [t('До', 'Before'), before?.tick],
            [t('Событие', 'Event'), event.tick],
            [t('После', 'After'), after?.tick],
          ].map(([label, tick]) => (
            <button
              key={label}
              disabled={typeof tick !== 'number'}
              onClick={() => typeof tick === 'number' && g.scrub(tick)}
            >
              {label} <b>{typeof tick === 'number' ? (tick / 60).toFixed(2) : '—'}</b>
            </button>
          ))}
        </footer>
      </aside>
    </>
  )
}
