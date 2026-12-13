import { parts } from './catalog'
import type { ImpactEvent, PartState, ReplayFrame, RobotBlueprint, RobotRuntime, V } from './shared'
import { measurements } from './sim/measurements'
import type { analyze } from './workshop/graph'
import { hull, margin } from './workshop/stability'

export type VisionMode = 'balance' | 'forces' | 'damage'
export const holdTicks = 90
export const vectorScale = { velocity: 5, forces: 1000, impacts: 250, max: 2.6 }
export type WheelReading = {
  id: string
  part?: PartState
  load?: number
}
export function staticBalance(stats: Pick<ReturnType<typeof analyze>, 'hull' | 'com' | 'mass' | 'margin'>) {
  return {
    com: stats.com,
    hull: stats.hull,
    mass: stats.mass,
    margin: stats.hull.length >= 3 ? stats.margin : undefined,
  }
}

// World-space suspension samples only. A resting chassis or a skid can touch
// the ground without a supported wheel. Missing telemetry must stay unknown.
export function balance(bp: RobotBlueprint, bot: RobotRuntime) {
  const wheels: WheelReading[] = [],
    points: { p: V; load: number }[] = []
  let total = 0,
    loaded = 0,
    detached = 0,
    unknown = 0,
    estimated = false,
    level = true
  let lo = Infinity,
    hi = -Infinity
  const byId = new Map(bot.parts.map((p) => [p.id, p]))
  for (const spec of bp.parts) {
    const def = parts[spec.type]
    if (def?.cat !== 'wheel' && def?.cat !== 'track') continue
    const part = byId.get(spec.id)
    const item: WheelReading = { id: spec.id, part }
    wheels.push(item)
    if (part?.detached) {
      detached++
      continue
    }
    if (!part || !Number.isFinite(part.load) || part.load < 0) {
      unknown++
      continue
    }
    item.load = part.load
    if (part.load === 0) continue
    loaded++
    total += part.load
    const samples = measurements(part)
    if (samples?.length) {
      for (const sample of samples) {
        if (!sample.reaction || !sample.load) continue
        if (sample.reaction[1] < sample.load * 0.999) level = false
        lo = Math.min(lo, sample.p[1])
        hi = Math.max(hi, sample.p[1])
        points.push({ p: sample.p, load: sample.load })
      }
    } else {
      // Transmitted / archived frames have aggregate loads, never the rays.
      // Show only the loaded module centres projected to a nominal horizontal plane.
      estimated = true
      points.push({ p: [part.p[0], part.p[1] - def.size[1] * 0.5, part.p[2]], load: part.load })
    }
  }
  const polygon = hull(points.map(({ p }) => ({ x: p[0], z: p[2] })))
  const plane =
    points.length && level && !unknown && (estimated || hi - lo < 0.045)
      ? points.reduce((sum, s) => sum + s.p[1], 0) / points.length
      : undefined
  const resting =
    plane !== undefined &&
    !estimated &&
    polygon.length >= 3 &&
    Math.hypot(...bot.v) < 0.12 &&
    Math.hypot(...bot.w) < 0.1 &&
    1 - 2 * (bot.q[0] ** 2 + bot.q[2] ** 2) > 0.998
  const distance = resting ? margin(polygon, { x: bot.com[0], z: bot.com[2] }) : undefined
  return {
    total,
    loaded,
    wheels,
    unknown,
    detached,
    points,
    hull: polygon,
    plane,
    estimated,
    margin: distance,
  }
}

export function stateOf(p: PartState | undefined) {
  if (!p) return 'unknown'
  if (p.detached) return 'detached'
  if (p.function <= 0 || p.hp <= 0) return 'failed'
  if (p.hp < 0.45 || p.function < 0.45) return 'critical'
  if (p.hp < 0.999 || p.function < 0.999) return 'worn'
  return 'ok'
}
export function assignment(type: string) {
  const cat = parts[type]?.cat
  const wheel = cat === 'wheel' || cat === 'track'
  const rpm =
    wheel ||
    cat === 'rotor' ||
    (cat === 'thrust' && type !== 'booster') ||
    type === 'gyro' ||
    ['hammer', 'axe', 'flipper', 'lifter', 'claw', 'arm', 'hinge', 'turret'].includes(type)
  return { wheel, rpm, thrust: wheel || cat === 'thrust' || type === 'magnet' }
}

// Read the last fully reached recorded frame, never interpolated pose.tick.
// The same lookup works on the short live ring and a replay after a seek.
export function latestContact(frames: readonly ReplayFrame[], tick: number, robot: number, part?: string) {
  let l = 0,
    r = frames.length
  while (l < r) {
    const mid = (l + r) >> 1
    if (frames[mid].tick <= tick) l = mid + 1
    else r = mid
  }
  let found: ImpactEvent | undefined
  for (let i = l - 1; i >= 0 && frames[i].tick >= tick - holdTicks; i--) {
    for (const e of frames[i].events) {
      if (e.robot !== robot || e.tick > tick || e.tick < tick - holdTicks) continue
      if (part !== undefined ? e.part !== part : e.kind !== 'impact' && e.kind !== 'contact') continue
      if (!found || e.tick > found.tick || (e.tick === found.tick && e.impulse > found.impulse)) found = e
    }
    if (found) break
  }
  return found
}
