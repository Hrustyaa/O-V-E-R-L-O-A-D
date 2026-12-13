import type { ImpactEvent, ReplayFrame, RobotBlueprint } from './shared'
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

export type Notice = {
  event: ImpactEvent
  kind: 'drive' | 'weapon' | 'part' | 'core' | 'heat'
  priority: number
}
export function consequence(
  events: ImpactEvent[],
  f: ReplayFrame,
  bp: RobotBlueprint,
  index: number,
  previous?: Notice,
) {
  let best =
    previous && previous.event.robot === index && f.tick - previous.event.tick < 78 ? previous : undefined
  const robot = f.robots[index]
  if (!robot) return
  for (const event of events) {
    if (event.robot !== index) continue
    const spec = bp.parts.find((p) => p.id === event.part)
    const state = robot.parts.find((p) => p.id === event.part)
    if (!spec || !state) continue
    const cat = parts[spec.type]?.cat
    const detached = event.kind === 'detach' && state.detached
    const failed = event.damage > 0 && (state.hp <= 0 || state.function <= 0)
    let kind: Notice['kind']
    if (cat === 'core' && failed && robot.out === 'core') kind = 'core'
    else if (detached || failed) {
      if (cat === 'rotor' || cat === 'weapon') kind = 'weapon'
      else if (cat === 'wheel' || cat === 'track' || cat === 'motor' || cat === 'thrust') kind = 'drive'
      else kind = 'part'
    } else if (event.kind === 'heat') kind = 'heat'
    else continue
    const priority = { core: 5, weapon: 4, drive: 3, part: 2, heat: 1 }[kind] + (detached ? 0.25 : 0)
    if (
      !best ||
      priority > best.priority ||
      (priority === best.priority && event.tick - best.event.tick > 36)
    )
      best = { event, kind, priority }
  }
  return best
}
