import type { Robot, Component } from './assembly'
import { cells, cores, motors, rotors, thrusters, wheels } from './shapes'
import { clamp, dt, side } from './math'

// A motor can still spin unloaded when all the wheels it serves have gone.
// That is not a usable drivetrain, even if the other side still has wheels.
export function drives(motor: Component, wheel: Component) {
  if (!motor.live || !motors.has(motor.type) || motor.group !== wheel.group) return false
  const centre = motor.owner.core.local.x
  const dx = motor.local.x - centre
  return Math.abs(dx) <= 0.01 || side(dx) === side(wheel.local.x - centre)
}

const selected = (bot: Robot, n: Component) =>
  n.group === 3 ? bot.input.third : n.group === 2 ? bot.input.secondary : bot.input.primary
function demand(bot: Robot, n: Component) {
  const { input: i } = bot
  const on = selected(bot, n)
  if (motors.has(n.type)) {
    const cmd = clamp(Math.abs(i.drive) + Math.abs(i.turn))
    return cmd ? 0.26 + 0.74 * cmd : 0
  }
  if (thrusters.has(n.type)) return bot.hover ? 1 : 0
  if (n.type === 'booster') return i.boost ? 1 : 0
  if (n.type === 'gyro') return i.manual && !on ? 0 : 0.66
  if (n.type === 'cooler' || cores.has(n.type)) return 1
  if (n.type === 'magnet') return on ? 1 : 0
  if (n.motion.length) {
    if (on) return 1
    if (rotors.has(n.type)) return 0
    const rest = n.type === 'hammer' || n.type === 'axe' ? n.range : 0
    return Math.abs(rest - n.jointPosition(n.motion.at(-1)!)) > 0.025 ? 0.42 : 0.06
  }
  return 0
}
export function supply(bot: Robot) {
  if (bot.input.lift > 0) bot.hover = true
  const batteries = bot.nodes.filter((n) => n.live && cells.has(n.type))
  bot.capacity = batteries.reduce((sum, n) => sum + n.def.capacity * n.state.function, 0)
  bot.energy = Math.min(bot.energy, bot.capacity)
  let budget = bot.out
    ? 0
    : Math.min(
        bot.energy / dt,
        batteries.reduce((sum, n) => sum + n.def.power * n.efficiency, 0),
      )
  bot.power = 0
  let cooling = 0
  const allocations = new Map<Component, number>()
  const channels = [0, 0, 0, 0]
  const channel = (n: Component) =>
    cores.has(n.type) || n.type === 'cooler' || n.type === 'booster' || thrusters.has(n.type) ? 0 : n.group
  for (const n of bot.nodes) {
    n.available = 0
    n.cooldown = Math.max(0, n.cooldown - dt)
    if (!n.live || cells.has(n.type) || wheels.has(n.type)) continue
    const load = demand(bot, n)
    n.state.active = load > 0 && n.efficiency > 0
    allocations.set(n, load)
    channels[channel(n)] += n.def.power * load * n.efficiency
  }
  for (let level = 0; level < 4; level++) {
    const fraction = channels[level] ? clamp(budget / channels[level]) : 0
    budget -= channels[level] * fraction
    for (const [n, load] of allocations) {
      if (channel(n) !== level) continue
      n.available = (load ? fraction : 0) * n.efficiency
      n.state.active = n.available > 0
      let factor = load
      if (load && motors.has(n.type)) {
        // Use last step's support as for thruster feedback below. Keep stall
        // current when a loaded axle is blocked, reduce only free running.
        const loaded = bot.nodes.some((w) => w.live && wheels.has(w.type) && w.state.load > 0 && drives(n, w))
        if (!loaded) factor *= 0.23
      }
      if (rotors.has(n.type) && load) {
        // Near free-running speed torque demand falls. Locked rotors still draw and heat.
        factor = 1 - 0.69 * clamp(Math.abs(n.omega) / Math.max(1, n.def.speed))
      }
      if (thrusters.has(n.type) && load)
        factor = 0.15 + 0.85 * clamp(n.state.thrust / Math.max(1, n.def.force))
      const draw = n.def.power * n.available * factor
      bot.power += draw
      if (n.type === 'cooler') cooling += n.available * n.def.force
      n.state.temp += dt * n.def.heat * factor * n.available
    }
  }
  bot.energy = Math.max(0, bot.energy - dt * bot.power)
  bot.heat = 22
  // A heat sink has a finite budget. It serves only warm connected parts.
  const hot = bot.nodes.filter((n) => n.live && n.state.temp > 22.01).length
  const thermalShare = cooling / Math.max(1, hot)
  for (const n of bot.nodes) {
    if (n.live && cells.has(n.type)) {
      n.state.active = n.efficiency > 0 && bot.energy > 0
      n.state.temp += dt * n.def.heat * clamp(bot.power / Math.max(1, n.def.power * batteries.length))
    }
    n.state.temp = Math.max(
      22,
      n.state.temp - dt * ((n.state.temp - 22) * 0.024 + (n.live ? thermalShare : 0)),
    )
    if (n.live) bot.heat = Math.max(bot.heat, n.state.temp)
  }
}
export { selected }
