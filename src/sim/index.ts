import R from '@dimforge/rapier3d-compat'
import { idle, type Input, type MatchConfig, type ReplayFrame } from '../shared'
import { extent } from '../workshop/graph'
import { Arena } from './arena'
import { Robot } from './assembly'
import { actuate } from './actuators'
import { supply } from './power'
import { traction, flight } from './drive'
import { Pilot } from './ai'
import { Damage } from './damage'
import { angle, dt, finite, length, mul, rot, sub, v, Y, type V } from './math'

let loading: Promise<void> | undefined
export function initPhysics() {
  return (loading ??= R.init())
}

export class Simulation {
  readonly world: R.World
  readonly arena: Arena
  readonly robots: Robot[]
  readonly damage: Damage
  readonly ai: Pilot[]
  tick = 0
  done = false
  winner = -1
  clamps = 0
  private disposed = false
  private lastPositions: V[] = []
  constructor(public config: MatchConfig) {
    const world = (this.world = new R.World(v(0, -9.81)))
    world.timestep = dt
    world.maxCcdSubsteps = 2
    world.numSolverIterations = 6
    this.arena = new Arena(world, config)
    this.robots = config.robots.map((bp, i) => {
      const base = Math.min(...bp.parts.map((p) => p.p[1] - extent(p)[1] / 2))
      const x = config.robots.length <= 2 ? 0 : (i % 2 ? 5.6 : -5.6) * (i < 2 ? 1 : -1)
      const z = i % 2 ? -8 : 8
      const yaw = Math.atan2(x, z)
      return new Robot(world, bp, i, v(x, 0.022 - base, z), angle(Y, yaw))
    })
    this.ai = this.robots.map((r) => new Pilot(r, this.arena))
    this.damage = new Damage(this.robots, this.arena)
  }
  private stop(bot: Robot, reason: string) {
    if (bot.out) return
    bot.out = reason
    const hits = [...bot.lastHits.entries()]
      .filter(([, tick]) => this.tick - tick < 480)
      .sort((a, b) => b[1] - a[1])
    hits.forEach(([i], rank) => (this.robots[i].score += rank ? 10 : 35))
  }
  private rules() {
    for (const b of this.robots) {
      if (b.out) continue
      const p = b.body.translation()
      // CCD may clamp travel to zero while retaining velocity against a wall.
      // A pinned chassis neither travels nor earns movement points in that case.
      const previous = this.lastPositions[b.index]
      const speed = Math.min(length(b.body.linvel()), previous ? length(sub(p, previous)) / dt : Infinity)
      this.lastPositions[b.index] = p
      const trying = Math.abs(b.input.drive) + Math.abs(b.input.turn) + Math.abs(b.input.lift) > 0.1
      const held = this.robots.some((other) => other.nodes.some((n) => n.grip?.target === b.body))
      const disabled = b.energy <= 0 || (!b.activeDrive && speed < 0.25)
      if (!held && (disabled || (trying && speed < 0.06 && Math.abs(b.body.angvel().y) < 0.1)))
        b.immobile += dt
      else if (!held) b.immobile = 0
      if (p.y < -2 || Math.max(Math.abs(p.x), Math.abs(p.z)) > 13.85) this.stop(b, 'ring')
      else if (b.core.state.hp <= 0) this.stop(b, 'core')
      else if (b.immobile >= 10) this.stop(b, 'immobile')
      else if (trying && speed > 0.5 && p.y < 2.4) b.score += dt * (Math.hypot(p.x, p.z) < 4 ? 1.5 : 0.5)
    }
    const live = this.robots.filter((r) => !r.out)
    const timeout = this.config.duration > 0 && this.tick >= 60 * this.config.duration
    const training = ['lab', 'sandbox', 'challenge'].includes(this.config.mode)
    if (timeout || !live.length || (!training && live.length === 1 && this.robots.length > 1)) {
      this.done = true
      live.sort((a, b) => b.score - a.score)
      this.winner =
        !live.length || (live.length > 1 && Math.abs(live[0].score - live[1].score) < 0.01)
          ? -1
          : live[0].index
    }
  }
  step(inputs: (Input | undefined)[] = []) {
    if (this.done || this.disposed) return
    this.tick++
    this.arena.update(this.tick * dt, !!inputs[0]?.gravitySwitch)
    for (const bot of this.robots) {
      bot.input = bot.out ? idle() : (inputs[bot.index] ?? this.ai[bot.index].play(this.tick, this.robots))
      supply(bot)
      traction(bot, this.arena)
      flight(bot, this.arena)
      actuate(bot, this.robots, this.arena)
      for (const n of bot.nodes) {
        if (!n.colliders.length) continue
        if (!n.live && n.main.isSleeping() && !this.arena.magnets.length) continue
        if (n.motion.length > 1)
          for (const m of n.motion)
            this.arena.field(
              m.body,
              m.body.worldCom(),
              mul(n.size, 0.72),
              m.body.rotation(),
              n.def.magnetic,
              n.def.mass * 0.5,
            )
        else this.arena.field(n.main, n.centre, n.size, n.rotation, n.def.magnetic, n.def.mass)
      }
    }
    this.arena.tow(this.robots[0].body, !!inputs[0]?.secondary)
    this.damage.capture(this.tick)
    this.world.step(this.damage.queue)
    this.damage.resolve()
    this.world.forEachRigidBody((b) => {
      if (!b.isDynamic() || b.isSleeping()) return
      const vel = b.linvel(),
        spin = b.angvel()
      if (!finite(vel) || !finite(spin) || !finite(b.translation()))
        throw new Error('Non-finite body at tick ' + this.tick)
      if (length(vel) > 58) {
        b.setLinvel(mul(vel, 58 / length(vel)), true)
        this.clamps++
      }
      if (length(spin) > 135) {
        b.setAngvel(mul(spin, 135 / length(spin)), true)
        this.clamps++
      }
      if (b.translation().y < -24) b.sleep()
    })
    this.rules()
  }
  frame(): ReplayFrame {
    return {
      tick: this.tick,
      robots: this.robots.map((b) => b.frame()),
      hazards: this.arena.hazards(),
      events: this.damage.events,
      gravity: this.arena.gravity,
      done: this.done,
      winner: this.winner,
    }
  }
  surrender(index: number) {
    if (this.done || !this.robots[index]) return
    if (['lab', 'challenge', 'sandbox'].includes(this.config.mode)) {
      this.done = true
      this.winner = -1
      return
    }
    this.stop(this.robots[index], 'surrender')
    if (this.robots.filter((b) => !b.out).length < 2) this.rules()
  }
  get stats() {
    return {
      bodies: this.world.bodies.len(),
      colliders: this.world.colliders.len(),
      contacts: this.damage.contacts,
      clamps: this.clamps,
    }
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.damage.queue.free()
    this.world.free()
  }
}
