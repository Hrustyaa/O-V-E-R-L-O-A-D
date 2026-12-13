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
  private regroup = 0
  private flank: number
  private last = idle()
  constructor(
    private bot: Robot,
    private arena: Arena,
  ) {
    this.flank = (arena.config.seed + bot.index) % 2 ? 1 : -1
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
    const tool = tools.find((n) => n.def.cat === 'weapon' || n.def.cat === 'rotor')
    const spinner = tools.some((n) => rotors.has(n.type))
    const hammer = tool?.type === 'hammer' || tool?.type === 'axe'
    const ram = tool?.type === 'ram'
    const wedge = tools.some((n) => n.type === 'wedge' || n.type === 'lifter' || n.type === 'flipper')
    const bare = !tool && !wedge
    const rolling = tools.filter((n) => wheels.has(n.type))
    const damaged = rolling.length < me.nodes.filter((n) => wheels.has(n.type)).length
    const reserve = me.energy < me.capacity * 0.17
    const overturned = rot(b.rotation(), Y).y < -0.4
    const righting =
      overturned && !lift && tools.some((n) => ['flipper', 'lifter', 'hammer', 'axe'].includes(n.type))
    const engaged = me.lastHits.has(enemy.index)
    const latest = me.lastHits.get(enemy.index) ?? -Infinity
    const light = me.mass < enemy.mass * 0.85 || tools.some((n) => n.type === 'speed')
    const grip = tools.some((n) => grippers.has(n.type))
    const holding = tools.some((n) => n.grip)
    let delta = sub(
      add(goal, mul(enemy.body.linvel(), clamp(range * 0.026, 0, 0.32) * (0.35 + difficulty * 0.3))),
      p,
    )
    if (tools.some((n) => n.type === 'speed') && range > 6)
      delta = add(delta, mul(rot(enemy.body.rotation(), X), me.index % 2 ? 2 : -2))
    // Preserve a clean run-up. After the first exchange, alternate the approach
    // on each disengagement, closing the offset before the point of contact.
    // A wedge already underneath a rival should keep pushing in line.
    const pushing = wedge && range < 4
    if (!holding && !pushing && (engaged || light || bare) && !flying) {
      const offset = bare ? 0.72 : light ? 1.8 : wedge ? 0.95 : ram ? 0 : 0.86
      const side = tool?.type === 'horizontal' ? -(tool.spec.direction ?? 1) : this.flank
      const cross = clamp((range - 2.1) / 2) * clamp((10 - range) / 3)
      delta = add(delta, mul(rot(enemy.body.rotation(), X), side * offset * cross))
      if (tool && range < 4.2) delta = add(delta, mul(right, -clamp(tool.local.x, -0.85, 0.85)))
    }
    if (holding) delta = mul(unit(goal), 10)
    const edge = Math.max(Math.abs(p.x), Math.abs(p.z)) > (pushing ? 11.9 : 10.1)
    const outward = dot(unit(p), b.linvel())
    if (edge && (outward > 2 || Math.max(Math.abs(p.x), Math.abs(p.z)) > 11.9)) delta = mul(p, -1)
    for (const h of this.arena.objects) {
      if (!['disc', 'press', 'hammer', 'post', 'lift', 'pusher'].includes(h.kind)) continue
      if (h.kind !== 'post' && !h.warn && !h.active) continue
      const gap = sub(h.body.translation(), p)
      gap.y = 0
      const d = length(gap)
      const route = unit(v(delta.x, 0, delta.z))
      const across = v(-route.z, 0, route.x)
      const along = dot(gap, route),
        lateral = dot(gap, across)
      const clearance = Math.min(3, 1.35 + Math.max(h.size.x, h.size.z) * 0.5)
      if (
        d < 3.8 + Math.min(1.8, velocity * 0.22) &&
        along > 0 &&
        along < range &&
        Math.abs(lateral) < clearance &&
        range > 2.5
      ) {
        const side = Math.abs(lateral) < 0.08 ? this.flank : lateral < 0 ? 1 : -1
        delta = add(gap, mul(across, side * clearance - lateral))
      }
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
    // Once clear of the initial impact, give a ram space to charge or
    // a spent arm time to return. Never back off a ledge or drop a grip.
    const cooldown = hammer && (tool?.cooldown ?? 0) > 0.43
    if (
      !holding &&
      !edge &&
      !flying &&
      tick >= this.regroup &&
      tick >= this.reverse &&
      range < 3.05 &&
      tick - latest < 95 &&
      (ram || cooldown || bare || (light && velocity < 2) || (spinner && velocity < 0.8))
    ) {
      this.flank *= -1
      this.reverse = tick + (ram ? 51 : 30)
      this.regroup = tick + (ram ? 164 : 122)
    }
    if (flying && !holding && range < 3.5 && Math.abs(err) > 0.8) {
      // A short counter-thrust breaks a sideways orbit without a vertical climb.
      drive = -0.24
      turn = bound(turn + yaw * 0.22)
    }
    if (damaged && !flying) {
      drive *= 0.75
      turn = bound(turn + yaw * 0.17)
    }
    if (hammer && range < 3 && Math.abs(err) < 0.48) drive *= 0.58
    if (reserve && range > 3) drive *= 0.77
    const withdrawing = !holding && (tick < this.reverse || (!edge && me.heat > 104))
    if (withdrawing) {
      drive = -0.85
      turn = bound(turn * 0.52 + this.flank * 0.23)
    }
    // A pinned vehicle can report velocity even while CCD clamps its travel.
    // A sustained escape pulse must continue long enough to disengage.
    if (!holding && me.immobile > 0.62 && tick >= this.reverse) {
      this.flank *= -1
      this.reverse = tick + 54
      this.regroup = tick + 128
      drive = -1
      turn = this.flank * 0.45
    }
    if (edge && outward > 2.5 && !holding) {
      // Brake across the boundary, never steer hard outward while reversing.
      drive = clamp(-dot(direction, unit(p)), -1, 1)
      turn *= 0.55
    }
    const closing = dot(sub(b.linvel(), enemy.body.linvel()), unit(sub(goal, p)))
    const reach = hammer ? 2.38 + clamp(closing * 0.085, 0, 0.93) : grip ? 2.65 : ram ? 2.55 : 2.78
    const ready =
      me.energy > 0 &&
      me.heat < 109 &&
      !!tool &&
      (spinner ? range < (reserve ? 4.2 : 8) : !withdrawing && range < reach && Math.abs(err) < 0.57)
    const fire = ready || holding || (righting && Math.floor(tick / 44) % 2 === 0)
    const trigger = (group: number) =>
      (tool?.group === group && fire) ||
      tools.some(
        (n) =>
          n.group === group &&
          n !== tool &&
          (n.motion.length > 0 || n.type === 'magnet') &&
          range < 3 &&
          !reserve,
      )
    return (this.last = {
      ...idle(),
      turn: recover ? 0 : turn,
      drive: recover ? 0 : drive,
      primary: trigger(1),
      secondary: trigger(2),
      third: trigger(3),
      lift: flying
        ? me.energy < me.capacity * 0.09
          ? -1
          : bound((Math.min(5.5, goal.y + (range > 5 ? 0.9 : 0.16)) - p.y) * 1.8 - b.linvel().y * 0.32)
        : recover
          ? 0.12
          : me.hover
            ? -1
            : 0,
      brake: !holding && ((edge && outward > 4) || (Math.abs(err) > 1.26 && velocity > 5.8)),
      boost:
        !edge &&
        !reserve &&
        !damaged &&
        !withdrawing &&
        Math.abs(err) < 0.09 &&
        range > 5 &&
        range < 8 &&
        me.heat < 96,
    })
  }
}
