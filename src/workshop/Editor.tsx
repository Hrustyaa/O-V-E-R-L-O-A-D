import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import {
  Check,
  Copy,
  EyeOff,
  FlipHorizontal,
  Grid3X3,
  Layers,
  Link2,
  Redo2,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { parts } from '../content'
import type { PartDefinition, PartInstance, RobotBlueprint, V } from '../shared'
import { useBay } from './context'
import { Catalog, requirement } from './Catalog'
import { Stats } from './Stats'
import { check } from './check'
import { decals, finishes, GRID, islands, MAX_PARTS, SANDBOX_PARTS } from './graph'
import {
  assemble,
  axisStep,
  component,
  initialPlacement,
  onFace,
  placementError,
  previewParts,
  proposed,
  spin,
  type Ghost,
} from './placement'
import type { History } from './history'
import { uid } from './ledger'
import { battleBlueprint } from './economy'

type Props = { history: History; publish: (bp: RobotBlueprint) => void; vision: boolean; xray: boolean }
type Drag = { id: number; part: PartInstance; x: number; y: number; fromCatalog: boolean; started: boolean }
const angles = ['iso', 'top', 'front', 'side', 'bottom', 'inside'] as const
const colors = ['#ff5b16', '#ee252d', '#27bddc', '#efc244', '#e8e9e5', '#2b353e', '#81ae6a']
const axes = ['X', 'Y', 'Z']

export function Editor({ history, publish, vision, xray }: Props) {
  const { profile, bp, stage, t, lang, run, edit, notice } = useBay()
  const ru = lang === 'ru'
  const [selected, select] = useState<string[]>([])
  const [hidden, hide] = useState<string[]>([])
  const [reflect, mirror] = useState(false)
  const [grid, setGrid] = useState(true)
  const [ghost, setGhost] = useState<Ghost>()
  const [name, setName] = useState(bp.name)
  const [view, setView] = useState<(typeof angles)[number]>('iso')
  const drag = useRef<Drag | null>(null)
  const current = useRef<Ghost | undefined>(undefined)
  const live = useMemo(() => battleBlueprint(profile, bp), [profile, bp])
  const active = bp.parts.find((p) => p.id === selected[0])
  const target = ghost?.part ?? active
  const info = target && parts[target.type]
  const next = ghost ? proposed(bp, ghost, reflect) : bp
  const issue = ghost && placementError(next, ghost, reflect, profile.demo)

  function preview(g?: Ghost) {
    current.current = g
    setGhost(g)
  }
  function cancel() {
    preview()
    drag.current = null
  }
  function accept(g = current.current) {
    if (!g) return
    const candidate = proposed(bp, g, reflect)
    const error = placementError(candidate, g, reflect, profile.demo)
    if (error) {
      notice(error)
      return
    }
    edit(candidate)
    select(previewParts(g, reflect).map((p) => p.id))
    cancel()
  }
  function start(part: PartInstance) {
    const fresh = { ...part, id: uid(), wear: undefined }
    preview({ part: initialPlacement(bp, fresh, active, reflect, profile.demo), moving: false })
  }
  function setGeometry(part: PartInstance) {
    preview({ part, moving: ghost?.moving ?? true })
  }
  function patch(attrs: Partial<PartInstance>) {
    if (ghost) preview({ ...ghost, part: { ...ghost.part, ...attrs } })
    else
      edit(
        assemble(
          bp,
          bp.parts.map((p) => (selected.includes(p.id) ? { ...p, ...attrs } : p)),
        ),
      )
  }
  function remove() {
    if (ghost) {
      cancel()
      return
    }
    if (!selected.length) return
    edit(
      assemble(
        bp,
        bp.parts.filter((p) => !selected.includes(p.id)),
      ),
    )
    select([])
  }
  function travel(back: boolean) {
    cancel()
    const to = back ? history.undo() : history.redo()
    publish(to)
    setName(to.name)
    select([])
    hide([])
  }
  async function save() {
    if (ghost) return notice('apply')
    const updated = {
      ...bp,
      id: profile.saved.some((p) => p.id === bp.id) ? bp.id : uid(),
      name: name.trim() || bp.name,
    }
    if (
      await run((p) => {
        const i = p.saved.findIndex((item) => item.id === updated.id)
        if (i < 0) {
          check(p.saved.length < 32, 'maxSaved')
          p.saved.unshift(updated)
        } else p.saved[i] = updated
      }, 'saved')
    )
      edit(updated)
  }

  useEffect(() => {
    stage.garage(live, {
      selected,
      hidden: ghost?.moving ? [...hidden, ghost.part.id] : hidden,
      grid,
      vision,
      xray,
      preview: ghost ? previewParts(ghost, reflect) : [],
      invalid: !!issue,
    })
  }, [stage, selected, hidden, live, grid, ghost, reflect, issue, vision, xray])

  function fromCatalog(d: PartDefinition, e: ReactPointer<HTMLButtonElement>) {
    if (e.button !== 0) return
    drag.current = {
      id: e.pointerId,
      part: component(d.id),
      x: e.clientX,
      y: e.clientY,
      fromCatalog: true,
      started: false,
    }
  }

  useEffect(() => {
    const canvas = stage.canvas
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.shiftKey) return
      const hit = stage.pick(e.clientX, e.clientY)
      const anchor = bp.parts.find((p) => p.id === hit?.id)
      if (current.current) {
        e.preventDefault()
        if (hit && anchor) accept({ ...current.current, part: onFace(current.current.part, anchor, hit) })
        else if (!bp.parts.length) accept()
        return
      }
      if (!anchor) {
        select([])
        return
      }
      e.preventDefault()
      select([anchor.id])
      canvas.setPointerCapture(e.pointerId)
      drag.current = {
        id: e.pointerId,
        part: anchor,
        x: e.clientX,
        y: e.clientY,
        fromCatalog: false,
        started: false,
      }
    }
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (d && e.pointerId !== d.id) return
      if (d && !d.started) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
        d.started = true
        if (d.fromCatalog) canvas.setPointerCapture(e.pointerId)
      }
      const g = d ? { part: d.part, moving: !d.fromCatalog } : current.current
      if (!g || (!d && (e.target !== canvas || e.buttons))) return
      const hit = stage.pick(e.clientX, e.clientY)
      const anchor = bp.parts.find((p) => p.id === hit?.id && p.id !== g.part.id)
      let part = g.part
      if (hit && anchor) part = onFace(g.part, anchor, hit)
      else if (d) {
        const pos = stage.plane(e.clientX, e.clientY, g.part.p[1])
        if (!pos) return
        const p = g.part.p.map((n, i) => (i === 1 ? n : n + GRID * Math.round((pos[i] - n) / GRID))) as V
        part = { ...g.part, p }
      } else return
      const prev = current.current
      if (!prev || prev.part.id !== part.id || prev.part.p.some((v, k) => v !== part.p[k]))
        preview({ ...g, part })
    }
    const up = (e: PointerEvent) => {
      const d = drag.current
      if (!d || e.pointerId !== d.id) return
      drag.current = null
      if (!d.started) return
      const el = document.elementFromPoint(e.clientX, e.clientY)
      if (el === canvas) accept()
      cancel()
    }
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const mod = e.ctrlKey || e.metaKey
      if (e.code === 'Escape' && (ghost || drag.current)) cancel()
      else if (e.code === 'Enter' && ghost) accept()
      else if (e.code === 'KeyZ' && mod) travel(!e.shiftKey)
      else if (e.code === 'KeyY' && mod) travel(false)
      else if (e.code === 'KeyD' && mod && active) start(active)
      else if (e.code === 'KeyS' && mod) void save()
      else if (e.code === 'Delete' || e.code === 'Backspace') remove()
      else if (e.code === 'KeyR' && target) setGeometry(spin(target, e.shiftKey ? 0 : 1))
      else if (e.code === 'KeyM') mirror(!reflect)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const events = new AbortController()
    const opts = { signal: events.signal, capture: true }
    canvas.addEventListener('pointerdown', down, opts)
    window.addEventListener('pointermove', move, opts)
    window.addEventListener('pointerup', up, opts)
    window.addEventListener('pointercancel', cancel, opts)
    window.addEventListener('blur', cancel, { signal: events.signal })
    window.addEventListener('keydown', key, opts)
    return () => events.abort()
  })

  const material = target?.finish ?? 'matte'
  const connected = () => {
    if (active)
      select(
        islands(bp.parts, bp.connections)
          .find((group) => group.includes(active))
          ?.map((p) => p.id) ?? [],
      )
  }
  return (
    <>
      <Catalog active={target?.type} drag={fromCatalog} pick={(item) => start(component(item.id))} />
      <div className="ovw-tools">
        <button disabled={!history.canUndo} title={t('undo')} onClick={() => travel(true)}>
          <Undo2 size={17} />
        </button>
        <button disabled={!history.canRedo} title={t('redo')} onClick={() => travel(false)}>
          <Redo2 size={17} />
        </button>
        <button aria-pressed={grid} title={t('grid')} onClick={() => setGrid(!grid)}>
          <Grid3X3 size={17} />
        </button>
        <button aria-pressed={reflect} title={t('mirror')} onClick={() => mirror(!reflect)}>
          <FlipHorizontal size={17} />
        </button>
        <button
          title={hidden.length ? t('showAll') : t('removeArmor')}
          aria-pressed={!!hidden.length}
          onClick={() =>
            hide(hidden.length ? [] : bp.parts.filter((p) => parts[p.type].cat === 'armor').map((p) => p.id))
          }
        >
          <Layers size={17} />
        </button>
        <select
          aria-label={t('view')}
          value={view}
          onChange={(e) => {
            const v = e.target.value as typeof view
            stage.view(v)
            setView(v)
          }}
        >
          {angles.map((angle) => (
            <option key={angle} value={angle}>
              {t(angle)}
            </option>
          ))}
        </select>
        <small>
          {next.parts.length} / {profile.demo ? SANDBOX_PARTS : MAX_PARTS}
        </small>
      </div>
      <aside className="ovw-right ovw-panel ovw-inspector">
        <div className="ovw-row">
          <input
            value={name}
            aria-label={t('name')}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name.trim() && name.trim() !== bp.name) edit({ ...bp, name: name.trim() })
            }}
          />
          <button title={t('save')} onClick={save}>
            <Save size={17} />
          </button>
        </div>
        {target && info ? (
          <>
            <h2>{info[lang]}</h2>
            <p className="ovw-dims">
              {info.mass} {t('kg')} · {info.size.join(' × ')} {t('m')} · {info.price} CR
            </p>
            {ghost && (
              <div className="ovw-row">
                <button disabled={!!issue} className="ovw-action" onClick={() => accept()}>
                  <Check size={16} />
                  {t(ghost.moving ? 'apply' : 'add')}
                </button>
                <button onClick={cancel}>
                  <X size={16} />
                  {t('cancel')}
                </button>
              </div>
            )}
            {issue && <p className="ovw-alert">{t(issue)}</p>}
            {!ghost && (
              <div className="ovw-row">
                <button title={t('duplicate')} onClick={() => start(target)}>
                  <Copy size={16} />
                </button>
                <button
                  title={t('hide')}
                  onClick={() => {
                    hide([...hidden, ...selected])
                    select([])
                  }}
                >
                  <EyeOff size={16} />
                </button>
                <button title={t('showGroup')} onClick={connected}>
                  <Link2 size={16} />
                </button>
                <button title={t('remove')} onClick={remove}>
                  <Trash2 size={16} />
                </button>
              </div>
            )}
            <h5>
              {t('shift')} / {t('rotate')}
              <em>0.25 {t('m')}</em>
            </h5>
            {axes.map((axis, k) => (
              <div className="ovw-row ovw-axis" key={k}>
                <button onClick={() => setGeometry(axisStep(target, k, -1))}>−{axis}</button>
                <b>{target.p[k]}</b>
                <button onClick={() => setGeometry(axisStep(target, k, 1))}>+{axis}</button>
                <button onClick={() => setGeometry(spin(target, k))}>
                  <RotateCw size={13} />
                  {axis}
                </button>
              </div>
            ))}
            <div className="ovw-colors">
              {colors.map((color) => (
                <button
                  style={{ background: color }}
                  key={color}
                  aria-label={t('paint') + ' ' + color}
                  aria-pressed={(target.color ?? bp.color) === color}
                  onClick={() => patch({ color })}
                />
              ))}
            </div>
            <div className="ovw-row">
              <select
                aria-label={t('finish')}
                value={material}
                onChange={(e) => patch({ finish: e.target.value })}
              >
                {finishes.map((finish, i) => (
                  <option key={finish} value={finish}>
                    {ru ? ['Матовый', 'Глянец', 'Металл'][i] : finish}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('decal')}
                value={target.decal ?? ''}
                onChange={(e) => patch({ decal: e.target.value || undefined })}
              >
                <option value="">{t('decal')} —</option>
                {decals.map((decal, i) => (
                  <option key={decal} value={decal}>
                    {['07', '///', 'OV', '⚠'][i]}
                  </option>
                ))}
              </select>
            </div>
            {(info.power > 0 || ['wheel', 'track'].includes(info.cat)) && info.cat !== 'battery' && (
              <div className="ovw-row">
                <select
                  aria-label={t('group')}
                  value={target.group ?? 1}
                  onChange={(e) => patch({ group: +e.target.value })}
                >
                  {[1, 2, 3].map((g) => (
                    <option key={g} value={g}>
                      {t('group')} {g}
                    </option>
                  ))}
                </select>
                <button title={t('direction')} onClick={() => patch({ direction: -(target.direction ?? 1) })}>
                  {target.direction === -1 ? '↺ −' : '↻ +'}
                </button>
              </div>
            )}
            {info.range > 0 && (
              <label>
                {t('range')}{' '}
                <input
                  type="range"
                  min=".1"
                  max="1"
                  step=".05"
                  value={target.limit ?? 1}
                  onChange={(e) => patch({ limit: +e.target.value })}
                />
              </label>
            )}
            <p className="ovw-note">{requirement(info, ru)}</p>
          </>
        ) : (
          <>
            <h2>{t('assembly')}</h2>
            <p>
              {ru
                ? 'Выберите модуль слева или щёлкните деталь робота.'
                : 'Choose a module on the left or click a part on the robot.'}
            </p>
            <select aria-label={t('details')} value="" onChange={(e) => select([e.target.value])}>
              <option value="">
                {t('details')} · {bp.parts.length}
              </option>
              {bp.parts.map((p, i) => (
                <option key={p.id} value={p.id}>
                  {String(i + 1).padStart(2, '0')} {parts[p.type][lang]}
                </option>
              ))}
            </select>
            <div className="ovw-colors">
              {colors.map((color) => (
                <button
                  style={{ background: color }}
                  key={color}
                  aria-label={t('paint') + ' ' + color}
                  aria-pressed={bp.color === color}
                  onClick={() => edit({ ...bp, color })}
                />
              ))}
            </div>
          </>
        )}
        <Stats robot={next} compact={!!target} expanded={vision} />
      </aside>
      <div className="ovw-hint">{t(ghost ? 'placing' : 'movement')}</div>
    </>
  )
}
