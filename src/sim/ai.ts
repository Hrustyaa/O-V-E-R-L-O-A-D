import { idle } from '../shared'
import type { Arena } from './arena'
import type { Robot } from './assembly'
import { add, bound, clamp, dot, F, length, mul, rot, seeded, sub, unit, v, X, Y } from './math'
import { grippers, rotors, thrusters, wheels } from './shapes'

export class Pilot {
  private random
  private next = 0
  private reverse = 0
  private stuck = 0
  private circling = 0
  private target = -1
  private last = idle()
  constructor(
    private bot: Robot,
    private arena: Arena,
  ) {
    this.random = seeded(arena.config.seed + bot.index * 3571)
  }
  play(tick: number, robots: Robot[]) {
    const me = this.bot,
      b = me.body,
      p = b.translation()
    const difficulty = this.arena.config.difficulty
    if (tick < this.next) return this.last
    const cadence = [14, 8, 5][difficulty] ?? 8
    this.next = tick + cadence
    let best = Infinity,
      enemy: Robot | undefined
    for (const rival of robots) {
      if (me === rival || rival.out) continue
      const cost =
        length(sub(rival.body.translation(), p)) *
        (this.target === rival.index ? 0.85 : 1) *
        (0.92 + this.random() * 0.16)
      if (cost < best) {
        enemy = rival
        best = cost
      }
    }
    if (!enemy) return (this.last = idle())
    this.target = enemy.index
    const direction = rot(b.rotation(), F),
      right = rot(b.rotation(), X)
    const goal = enemy.body.translation(),
      range = length(sub(goal, p))
    const velocity = length(b.linvel()),
      yaw = b.angvel().y
    const tools = me.nodes.filter((n) => n.live && n.efficiency > 0.05)
    const lift = tools.some((n) => thrusters.has(n.type))
    const flying = lift && !tools.some((n) => wheels.has(n.type))
    // A hybrid lying on its side cannot steer on wheels. Try the same lift
    // and auto-trim commands available to a player, then settle on the deck.
    const recover = lift && !flying && rot(b.rotation(), Y).y < 0.8 && me.energy > 0
    const spinner = tools.some((n) => rotors.has(n.type))
    const grip = tools.some((n) => grippers.has(n.type))
    const holding = tools.some((n) => n.grip)
    let delta = sub(
      add(goal, mul(enemy.body.linvel(), clamp(range * 0.026, 0, 0.32) * (0.35 + difficulty * 0.3))),
      p,
    )
    if (tools.some((n) => n.type === 'speed') && range > 6)
      delta = add(delta, mul(rot(enemy.body.rotation(), X), me.index % 2 ? 2 : -2))
    if (holding) delta = mul(unit(goal), 10)
    if (Math.abs(p.x) > 11.9 || Math.abs(p.z) > 11.9) delta = mul(p, -1)
    for (const h of this.arena.objects) {
      if (!['disc', 'press', 'hammer', 'post', 'lift', 'pusher'].includes(h.kind)) continue
      if (h.kind !== 'post' && !h.warn && !h.active) continue
      const gap = sub(h.body.translation(), p)
      gap.y = 0
      const d = length(gap)
      if (d < 3.8 && dot(gap, delta) > 0 && range > 2.5)
        delta = add(delta, mul(right, (dot(gap, right) < 0 ? 1 : -1) * (4 - d) * 2.75))
    }
    const forward = dot(delta, direction)
    const err = Math.atan2(dot(delta, right), forward) + (this.random() - 0.5) * (0.21 - difficulty * 0.08)
    let turn = bound(err * 1.12 + yaw * 0.29)
    let drive = clamp(1 - Math.abs(err) * 0.63, 0, 1)
    if (Math.abs(err) > 0.6) drive *= 0.34
    if (range < 2.4 && spinner) drive *= 0.61
    // On ice two nose-to-nose machines can slide together, neither closing
    // nor steering clear. Back out of that push as well as a stationary jam.
    const locked =
      range < 3.5 &&
      velocity < 1.7 &&
      this.last.drive > 0.5 &&
      Math.abs(err) < 0.4 &&
      dot(direction, rot(enemy.body.rotation(), F)) < -0.6 &&
      length(sub(b.linvel(), enemy.body.linvel())) < 0.45
    const blocked = velocity < 0.52 && this.last.drive > 0.3
    if (!holding && (blocked || locked)) this.stuck += cadence
    else this.stuck = 0
    // At close range two pilots can follow the same turning circle forever.
    // Reuse the existing reverse manoeuvre if neither is lining up a strike.
    if (tick >= this.reverse && !holding && range < 3.8 && Math.abs(err) > 0.6 && velocity > 0.6)
      this.circling += cadence
    else this.circling = 0
    if (this.stuck > 52 || this.circling > 150) {
      this.reverse = tick + (locked && velocity > 0.52 ? 68 : 40)
      this.stuck = 0
      this.circling = 0
    }
    if (tick < this.reverse || me.heat > 104) {
      drive = -0.85
      turn *= -0.65
    }
    const ready = (spinner ? range < 8 : range < (grip ? 2.65 : 3.4)) && me.heat < 109
    return (this.last = {
      ...idle(),
      turn: recover ? 0 : turn,
      drive: recover ? 0 : drive,
      primary: ready || holding,
      secondary: range < 5,
      third: range < 4,
      lift: flying
        ? me.energy < me.capacity * 0.09
          ? -1
          : bound((Math.min(5.5, goal.y + (range > 5 ? 0.9 : 0.16)) - p.y) * 1.8 - b.linvel().y * 0.32)
        : recover
          ? 0.12
          : me.hover
            ? -1
            : 0,
      brake: !holding && Math.abs(err) > 1.26 && velocity > 5.8,
      boost: Math.abs(err) < 0.09 && range > 5 && range < 8 && me.heat < 96,
    })
  }
}
