import { stateOf } from './vision'
import type { Connection, ImpactEvent, ReplayFrame, RobotBlueprint } from './shared'
import { parts } from './catalog'

// Rounded nearest-rank p50/p90 of per-tick contact peaks, in N·s. See docs/polish/A1.md.
// Perceptual calibration only. Never imported into the simulation.
export const impactThresholds = { medium: 55, heavy: 300 } as const
// Local live presentation only. Fade out of a brief accent instead of
// holding the camera and driveline at 40% speed for nine frames.
export const accentSeconds = 0.13
export function impactRate(remaining: number) {
  const u = Math.min(1, Math.max(0, remaining / accentSeconds))
  return 1 - 0.45 * u * u * (3 - 2 * u)
}
export type ImpactBand = 'light' | 'medium' | 'heavy'
export function classifyImpact(e: ImpactEvent) {
  const hit = e.kind === 'impact' || e.kind === 'contact'
  const band: ImpactBand | null =
    !hit || !Number.isFinite(e.impulse) || e.impulse <= 0
      ? null
      : e.impulse >= impactThresholds.heavy
        ? 'heavy'
        : e.impulse >= impactThresholds.medium
          ? 'medium'
          : 'light'
  return { band, critical: e.kind === 'detach' }
}

// Keep the original per-side events in the recording and UI. Merge only mirrored
// collider responses for a single burst. Detached pieces retain their own positions.
export function presentationEvents(events: ImpactEvent[]) {
  if (events.length < 2) return events
  const result: ImpactEvent[] = []
  const strikes = new Map<string, ImpactEvent>()
  const seen = new Set<string>()
  for (const e of events) {
    if (seen.has(e.id)) continue
    seen.add(e.id)
    if (e.kind === 'impact' && e.attacker >= 0) {
      const key = [
        e.tick,
        Math.min(e.robot, e.attacker),
        Math.max(e.robot, e.attacker),
        ...e.p,
        e.impulse,
      ].join('/')
      const prior = strikes.get(key)
      if (prior && prior.robot === e.attacker) {
        strikes.delete(key)
        continue
      }
      strikes.set(key, e)
    }
    result.push(e)
  }
  return result
}

// One window per Game and playback pass. Snapshots may carry several source ticks.
export class EventWindow {
  private seen = new Map<string, number>()
  reset() {
    this.seen.clear()
  }
  take(events: ImpactEvent[], tick: number) {
    if (!events.length) return events
    for (const [id, t] of this.seen) if (t < tick - 120) this.seen.delete(id)
    return events.filter((e) => {
      if (e.tick > tick || e.tick < tick - 120 || this.seen.has(e.id)) return false
      this.seen.set(e.id, e.tick)
      return true
    })
  }
}

// Connection failures can be recorded without an ImpactEvent (e.g. fatigue).
// Keep that observation distinct from a physical impact, with no guessed impulse.
type LinkReading = { kind: 'link'; id: string; robot: number; tick: number; part?: never }
export type NoticeItem = {
  event: ImpactEvent | LinkReading
  kind: 'drive' | 'weapon' | 'part' | 'core' | 'heat' | 'link'
  reason: 'detached' | 'failed' | 'damaged' | 'heat' | 'broken' | 'weakened'
  priority: number
  link?: Connection
}
export type Notice = NoticeItem & { more: NoticeItem[] }
const lifetime = 78

export function consequence(
  events: ImpactEvent[],
  f: ReplayFrame,
  bp: RobotBlueprint,
  index: number,
  previous?: Notice,
  prior?: ReplayFrame,
): Notice | undefined {
  const robot = f.robots[index]
  if (!robot) return
  const old = prior?.robots[index]
  const items: NoticeItem[] = []
  function add(item: NoticeItem) {
    const { event: e, link } = item
    if (e.robot !== index || e.tick > f.tick || f.tick - e.tick >= lifetime) return
    const i = items.findIndex((other) =>
      link ? other.link?.id === link.id : !other.link && other.event.part === e.part,
    )
    if (i < 0) items.push(item)
    else if (
      item.priority > items[i].priority ||
      (item.reason === 'detached' && items[i].reason !== 'detached')
    )
      items[i] = item
  }
  for (const event of events) {
    if (event.robot !== index || event.kind === 'landing') continue
    const spec = bp.parts.find((p) => p.id === event.part)
    const state = robot.parts.find((p) => p.id === event.part)
    if (!spec || !state || !parts[spec.type]) continue
    const cat = parts[spec.type].cat
    const before = old?.parts.find((p) => p.id === state.id)
    const condition = stateOf(state)
    let reason: NoticeItem['reason']
    if (event.kind === 'detach') {
      if (!state.detached || before?.detached) continue
      reason = 'detached'
    } else {
      if (state.detached || !(event.damage > 0) || (before && before.hp <= state.hp)) continue
      if (condition === 'failed' && stateOf(before) !== 'failed') reason = 'failed'
      else if (event.kind === 'heat') reason = 'heat'
      else if (
        condition !== 'ok' &&
        condition !== 'failed' &&
        (event.damage >= 0.025 || (before && condition === 'critical' && stateOf(before) !== 'critical'))
      )
        reason = 'damaged'
      else continue
    }
    const kind =
      reason === 'heat'
        ? 'heat'
        : cat === 'core'
          ? 'core'
          : cat === 'rotor' || cat === 'weapon'
            ? 'weapon'
            : ['wheel', 'track', 'motor', 'thrust'].includes(cat)
              ? 'drive'
              : 'part'
    const priority =
      reason === 'damaged'
        ? 1
        : reason === 'heat'
          ? 1.1
          : { core: 6, weapon: 5, drive: 4, part: 3, heat: 1.1 }[kind] + (reason === 'detached' ? 0.25 : 0)
    add({ event, kind, reason, priority })
  }
  if (old?.connections && robot.connections) {
    for (const [i, link] of robot.connections.entries()) {
      if (link.health >= 1) continue
      const last =
        old.connections[i]?.id === link.id
          ? old.connections[i]
          : old.connections.find((l) => l.id === link.id)
      if (!last || last.health <= link.health) continue
      const broken = link.health <= 0
      if (!broken && !(last.health >= 0.5 && link.health < 0.5)) continue
      if (
        ![link.a, link.b].every(
          (id) => bp.parts.some((p) => p.id === id) && robot.parts.some((p) => p.id === id && !p.detached),
        )
      )
        continue
      add({
        event: { kind: 'link', id: link.id, robot: index, tick: f.tick },
        kind: 'link',
        link,
        reason: broken ? 'broken' : 'weakened',
        priority: broken ? 2.5 : 1.5,
      })
    }
  }
  // Most keys only carry motion. Avoid sorting/reallocating every previous
  // notice while stepping through the bounded history on a HUD refresh.
  if (
    previous &&
    !items.length &&
    previous.event.robot === index &&
    previous.event.tick <= f.tick &&
    f.tick - previous.event.tick < lifetime &&
    previous.more.every((it) => f.tick - it.event.tick < lifetime)
  )
    return previous
  if (previous) {
    const changes = items.splice(0)
    add(previous)
    for (const item of previous.more) add(item)
    for (const item of changes) add(item)
  }
  if (!items.length) return
  items.sort((a, b) => {
    // New losses must always be visible. Rank simultaneous losses by subsystem.
    const tier = (n: NoticeItem) => (n.priority >= 3 ? 2 : n.priority >= 2 ? 1 : 0)
    return tier(b) - tier(a) || b.event.tick - a.event.tick || b.priority - a.priority
  })
  const [head, ...more] = items
  if (
    head === previous &&
    more.length === previous.more.length &&
    more.every((it, i) => it === previous.more[i])
  )
    return previous
  // Do not retain the previous item's own history in a secondary row.
  return {
    ...head,
    more: more.map(({ event, kind, reason, priority, link }) => ({ event, kind, reason, priority, link })),
  }
}

// Use the frame associated with each event, not the last state of an entire
// render batch. The same bounded window works after a seek or a focus change.
export function noticeAt(
  frames: ReplayFrame[],
  frame: ReplayFrame,
  bp: RobotBlueprint,
  index: number,
  tick: number,
) {
  const end = frames.findLastIndex((f) => f.tick <= frame.tick && f.tick <= tick)
  if (end < 0) return []
  let first = end
  while (first > 0 && frames[first - 1].tick > tick - lifetime) first--
  let current: Notice | undefined
  for (let i = first; i <= end; i++) {
    const key = frames[i]
    if (key.tick <= tick - lifetime) continue
    current = consequence(key.events, key, bp, index, current, frames[i - 1])
  }
  if (!current) return []
  const bot = frame.robots[index]
  return [current, ...current.more].filter(({ event, reason, link }) => {
    if (event.tick > tick || tick - event.tick >= lifetime) return false
    if (link) return [link.a, link.b].every((id) => bot.parts.some((p) => p.id === id && !p.detached))
    const state = bot.parts.find((p) => p.id === event.part)
    if (!state || state.detached !== (reason === 'detached')) return false
    if (reason === 'failed') return stateOf(state) === 'failed'
    return reason === 'detached' || stateOf(state) !== 'failed'
  })
}
