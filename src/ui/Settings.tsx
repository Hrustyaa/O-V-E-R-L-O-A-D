import { useState } from 'react'
import { keys, keyName, type Action, type Options } from '../input'
import { Board, useText, useGame } from './Common'
const actions: Record<Action, [string, string]> = {
  forward: ['Вперёд', 'Forward'],
  back: ['Назад', 'Reverse'],
  left: ['Влево', 'Left'],
  right: ['Вправо', 'Right'],
  primary: ['Группа 1', 'Group 1'],
  secondary: ['Группа 2', 'Group 2'],
  third: ['Группа 3', 'Group 3'],
  boost: ['Ускорение', 'Boost'],
  brake: ['Тормоз', 'Brake'],
  lift: ['Подъём', 'Climb'],
  down: ['Снижение', 'Descend'],
  pitch: ['Тангаж +', 'Pitch +'],
  dive: ['Тангаж −', 'Pitch −'],
  roll: ['Крен −', 'Roll −'],
  bank: ['Крен +', 'Roll +'],
  manual: ['Ручной полёт', 'Manual flight'],
  gravity: ['Гравитация', 'Gravity'],
  camera: ['Камера', 'Camera'],
  vision: ['Physics Vision', 'Physics Vision'],
  xray: ['X-Ray', 'X-Ray'],
  pause: ['Пауза', 'Pause'],
  photo: ['Без HUD', 'Hide HUD'],
  step: ['Шаг', 'Step'],
}
export function Settings({ back, apply }: { back: () => void; apply: (o: Options) => void }) {
  const g = useGame(),
    o = g.options,
    t = useText()
  const [page, set] = useState(0),
    [edit, bind] = useState<Action>()
  const list = [t('Изображение', 'Display'), t('Звук', 'Audio'), t('Управление', 'Controls')]
  const slider = (k: 'music' | 'effects' | 'ui' | 'shake' | 'deadzone', l: string) => (
    <label className="row">
      {l}
      <span>
        {Math.round(o[k] * 100)}%{' '}
        <input
          aria-label={l}
          type="range"
          min="0"
          max={k === 'deadzone' ? 0.5 : 1}
          step=".01"
          value={o[k]}
          onChange={(e) => apply({ ...o, [k]: +e.target.value })}
        />
      </span>
    </label>
  )
  const toggle = (k: 'flashes' | 'slow', l: string) => (
    <label className="row">
      {l}
      <input type="checkbox" checked={o[k]} onChange={() => apply({ ...o, [k]: !o[k] })} />
    </label>
  )
  return (
    <Board back={back} title={t('Настройки', 'Settings')}>
      <div className="split">
        <div className="stack">
          {list.map((l, i) => (
            <button key={i} className={'btn pick ' + (i === page ? 'hot' : '')} onClick={() => set(i)}>
              {l}
            </button>
          ))}
        </div>
        <div className="pane stack">
          {!page ? (
            <>
              <label className="row">
                {t('Язык', 'Language')}
                <select
                  value={o.lang}
                  onChange={(e) => apply({ ...o, lang: e.target.value as Options['lang'] })}
                >
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="row">
                {t('Качество', 'Graphics')}
                <select value={o.quality} onChange={(e) => apply({ ...o, quality: +e.target.value })}>
                  {['Low', 'Medium', 'High', 'Ultra'].map((l, i) => (
                    <option key={l} value={i}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {slider('shake', t('Тряска камеры', 'Camera shake'))}
              {toggle('flashes', t('Вспышки', 'Flashes'))}
              {toggle('slow', t('Замедление при ударе', 'Impact slow motion'))}
            </>
          ) : page === 1 ? (
            <>
              {slider('music', t('Музыка', 'Music'))}
              {slider('effects', t('Эффекты', 'Effects'))}
              {slider('ui', t('Интерфейс', 'Interface'))}
            </>
          ) : (
            <>
              <small>
                {t(
                  'Нажмите клавишу для замены. Совпадающие назначения поменяются местами.',
                  'Press a key to remap. Duplicate assignments swap places.',
                )}
              </small>
              {slider('deadzone', t('Мёртвая зона', 'Dead zone'))}
              <p>
                {t(
                  'Геймпад · LS движение, RS наклон, A/X/Y механизмы, RT ускорение, LT тормоз, RB/B высота, LB камера, Start пауза. Мышь · тяните для обзора, колесо для масштаба.',
                  'Gamepad · LS steer, RS tilt, A/X/Y groups, RT boost, LT brake, RB/B altitude, LB view, Start pause. Mouse · drag to look, scroll to zoom.',
                )}
              </p>
              {(Object.keys(actions) as Action[]).map((k) => (
                <label key={k} className="row">
                  {t(...actions[k])}
                  <button
                    className="btn"
                    onBlur={() => bind(undefined)}
                    onKeyDown={(e) => {
                      if (edit !== k) return
                      e.preventDefault()
                      e.stopPropagation()
                      const next = { ...o.keys },
                        other = (Object.keys(next) as Action[]).find((x) => next[x] === e.code)
                      if (other) next[other] = next[k]
                      next[k] = e.code
                      apply({ ...o, keys: next })
                      bind(undefined)
                    }}
                    onClick={(e) => {
                      e.currentTarget.focus()
                      bind(k)
                    }}
                  >
                    {edit === k ? '…' : keyName(o.keys[k])}
                  </button>
                </label>
              ))}
              <button className="btn" onClick={() => apply({ ...o, keys: { ...keys } })}>
                {t('Сбросить', 'Reset')}
              </button>
            </>
          )}
        </div>
      </div>
    </Board>
  )
}
const formula = [
  [
    'a = F / m',
    'При той же силе тяжёлая машина разгоняется дольше.',
    'A heavier machine accelerates less under the same force.',
  ],
  [
    'p = mv  ·  J = Δp',
    'Импульс силы меняет импульс тела. Удар смещает обе машины.',
    'Impulse changes momentum. Impacts affect both machines.',
  ],
  ['τ = r × F', 'Тяга вдали от центра масс разворачивает машину.', 'Off-centre thrust turns your machine.'],
  [
    'E = mv² / 2',
    'Вдвое больше скорость — вчетверо больше кинетическая энергия.',
    'Double the speed gives four times the kinetic energy.',
  ],
  [
    'I = Σ mᵢrᵢ²  ·  Eᵣ = Iω² / 2',
    'Для точечных масс вдали от оси инерция выше. Ротор разгоняется медленнее.',
    'Point masses farther from the axis increase inertia. Spin-up takes longer.',
  ],
  [
    'F ≤ μN',
    'Цепкая резина помогает тормозить. На льду отпускайте газ до поворота.',
    'Sticky rubber helps braking. Coast before turning on ice.',
  ],
  [
    'P = ΔE / Δt',
    'Мощность — скорость передачи энергии. Несколько приводов делят одну батарею.',
    'Power is the rate of energy transfer. Actuators share a battery.',
  ],
  [
    'W = mg',
    'При меньшей тяжести легче взлететь, но масса та же. Высокий центр масс повышает риск переворота.',
    'Lower gravity eases take-off at the same mass. A high centre of mass reduces stability.',
  ],
]
export function Guide({ back }: { back: () => void }) {
  const t = useText()
  return (
    <Board title={t('Справочник', 'Handbook')} back={back}>
      <div className="pane stack guide">
        {formula.map(([f, r, e]) => (
          <div className="row" key={f}>
            <b>{f}</b>
            {t(r, e)}
          </div>
        ))}
        <p>
          {t(
            'V — измерения, X — внутренние связи. Деформация локальная, разрыв креплений рассчитывается приближённо.',
            'V for measurements, X for internal links. Local deformation and approximate joint failure.',
          )}
        </p>
        <small>
          OVERLOAD · Moonlight — Bogart VGM (CC BY 4.0) · Hot Roadway — MintoDog (CC0) · Stunt Rally sounds —
          Halleck, sagetyrtle (CC BY-SA 3.0) · {t('Монтаж и сведение', 'Editing and mix')} — OVERLOAD ·
          <a href="./THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
            {t('Авторы и лицензии', 'Credits and licenses')}
          </a>{' '}
          · OpenAI ImageGen · Three.js · Rapier · React · Lucide · Oswald · Roboto Condensed · IBM Plex Mono
        </small>
      </div>
    </Board>
  )
}
