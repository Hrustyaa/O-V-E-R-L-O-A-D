import type { ImpactEvent, RobotRuntime, V } from './shared'

export const strength = (e: ImpactEvent) => Math.min(1, Math.max(0, e.impulse / 540))
export const tier = (e: ImpactEvent) => (e.impulse >= 440 ? 'heavy' : e.impulse >= 120 ? 'medium' : 'light')

// Damage can report both sides of the same contact with different ids.
// The opposite part id isn't in the protocol. Match the shared point and impulse.
export class Contacts {
  private seen = new Map<string, number>()
  private tick = -1
  clear() {
    this.seen.clear()
    this.tick = -1
  }
  take(events: ImpactEvent[], tick: number) {
    if (tick < this.tick) this.clear()
    this.tick = tick
    if (!events.length) return events
    for (const [key, t] of this.seen) if (tick - t > 60) this.seen.delete(key)
    return events.filter((e) => {
      const id = e.tick + ':' + e.id
      const pair =
        e.kind === 'detach' || e.kind === 'heat' || e.attacker < 0
          ? [e.tick, e.kind, e.robot, e.part].join('/')
          : [e.tick, Math.min(e.robot, e.attacker), Math.max(e.robot, e.attacker), ...e.p, e.impulse].join(
              '/',
            )
      if (this.seen.has(id) || this.seen.has(pair)) return false
      this.seen.set(id, e.tick)
      this.seen.set(pair, e.tick)
      return true
    })
  }
}

function velocity(bot: RobotRuntime | undefined, p: V): V {
  if (!bot) return [0, 0, 0]
  const [a, b, c] = bot.w
  const x = p[0] - bot.com[0],
    y = p[1] - bot.com[1],
    z = p[2] - bot.com[2]
  return [bot.v[0] + b * z - c * y, bot.v[1] + c * x - a * z, bot.v[2] + a * y - b * x]
}
export function slip(e: ImpactEvent, robots: RobotRuntime[]) {
  const a = velocity(robots[e.robot], e.p),
    b = velocity(robots[e.attacker], e.p)
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2]
  const [i, j, k] = e.n
  return Math.hypot(y * k - z * j, z * i - x * k, x * j - y * i) / (Math.hypot(i, j, k) || 1)
}
