// A0 only. Run from the repository root with node --import tsx docs/a0/measure.ts
// Output on stdout. No changes to game data, browser profiles or production code.
import assert from 'node:assert/strict'
import { presets, parts } from '../../src/content'
import { initPhysics, Simulation } from '../../src/sim'
import { idle, type ReplayFrame, type MatchConfig, type ImpactEvent } from '../../src/shared'

await initPhysics()
const peaks: number[] = []
const samples: Record<string, { match: string; event: ImpactEvent; before: unknown; after: unknown }> = {}
// Full config + snapshots for B. These are separate samples, not a Recording.
const sampleTicks = new Map([
  [17, [1, 60, 68, 69, 70, 496, 686, 687, 772]],
  [42, [1065]],
  [93, [4104]],
])
const fixtures: Record<string, { config: MatchConfig; frames: ReplayFrame[] }> = {}
let rotor: object | undefined, quiet: object | undefined
function snapshot(f: ReplayFrame, e: ImpactEvent) {
  const b = f.robots[e.robot],
    part = b.parts.find((x) => x.id === e.part)!
  return {
    tick: f.tick,
    hp: part.hp,
    function: part.function,
    detached: part.detached,
    mass: b.mass,
    links: b.connections.filter((x) => x.a === e.part || x.b === e.part).map((x) => [x.id, x.health]),
  }
}
function run(seed: number, drive = false) {
  const config: MatchConfig = {
    id: 'a0-' + seed + (drive ? '-drive' : ''),
    mode: 'duel',
    robots: structuredClone([presets[1], presets[3]]),
    arena: 1,
    duration: 180,
    difficulty: 1,
    seed,
  }
  const sim = new Simulation(config)
  const ticks = drive ? undefined : sampleTicks.get(seed)
  if (ticks) fixtures[config.id] = { config, frames: [] }
  const counts: Record<string, number> = {}
  let firstContact: number | null = null,
    firstLoss: number | null = null,
    firstDetach: number | null = null,
    peak = 0
  let prev = sim.frame()
  try {
    while (!sim.done && sim.tick < (drive ? 180 : 60 * config.duration)) {
      sim.step(drive ? [{ ...idle(), drive: 1, primary: true }] : [])
      const frame = sim.frame(),
        { tick, events } = frame
      assert.equal(new Set(events.map((e) => e.id)).size, events.length)
      if (ticks?.includes(tick)) fixtures[config.id].frames.push(structuredClone(frame))
      if (!drive && !events.length && !quiet) quiet = { match: config.id, frame }
      if (!drive && tick === 60 && !rotor) {
        const robot = 0,
          b = frame.robots[robot]
        const spec = config.robots[robot].parts.find((x) => parts[x.type].cat === 'rotor')!
        const part = b.parts.find((x) => x.id === spec.id)!
        assert.ok(part.active && Math.abs(part.rpm) > 0 && !part.detached)
        rotor = { match: config.id, tick, robot, spec, part, v: b.v, power: b.power, out: b.out }
      }
      const max = Math.max(
        0,
        ...events.filter((e) => e.kind === 'impact' || e.kind === 'contact').map((e) => e.impulse),
      )
      if (max) {
        firstContact ??= tick
        peak = Math.max(max, peak)
        if (!drive) peaks.push(max)
      }
      for (const e of events) {
        assert.equal(e.tick, tick)
        assert.ok(e.damage >= 0 && e.damage <= 1 && Number.isFinite(e.impulse))
        counts[e.kind] = (counts[e.kind] ?? 0) + 1
        if (e.damage > 0) firstLoss ??= tick
        if (e.kind === 'detach') firstDetach ??= tick
        if (drive) continue
        function save(key: string) {
          samples[key] = { match: config.id, event: e, before: snapshot(prev, e), after: snapshot(frame, e) }
        }
        if (!samples[e.kind]) save(e.kind)
        if (
          e.kind === 'contact' &&
          e.impulse === max &&
          e.impulse < (samples.light?.event.impulse ?? Infinity)
        )
          save('light')
        if (e.kind === 'impact' && e.impulse > (samples.heavy?.event.impulse ?? 0)) save('heavy')
        if (e.kind === 'detach') {
          const source = events.findLast(
            (x) => x.robot === e.robot && x.part === e.part && x.kind === 'impact' && x.impulse === e.impulse,
          )
          if (source && (!samples.separation || samples.separation.event.impulse < e.impulse)) {
            save('separation')
            samples.strike = { ...samples.separation, event: source }
          }
          if (e.impulse === 0 && !samples.indirect) save('indirect')
        }
      }
      prev = frame
    }
    if (!drive) assert.ok(prev.done)
    return {
      id: config.id,
      seed,
      firstContact,
      firstLoss,
      firstDetach,
      peak,
      counts,
      ticks: sim.tick,
      seconds: sim.tick / 60,
      done: prev.done,
      winner: prev.winner,
      out: prev.robots.map((b) => b.out),
      detached: prev.robots.map((b) => b.parts.filter((x) => x.detached).length),
    }
  } finally {
    sim.dispose()
  }
}
const runs = [17, 42, 93, 2026, 2027].map((seed) => run(seed))
const drive = run(17, true)
peaks.sort((a, b) => a - b)
const value = (p: number) => peaks[Math.ceil(peaks.length * p) - 1]
assert.ok(samples.light && samples.heavy && samples.separation && rotor && quiet)
console.log(
  JSON.stringify(
    process.argv.includes('--fixtures')
      ? fixtures
      : {
          mode: 'duel',
          arena: 1,
          duration: 180,
          difficulty: 1,
          stepSeconds: 1 / 60,
          robots: [presets[1].name, presets[3].name],
          runs,
          drive,
          perTickPeaks: {
            n: peaks.length,
            min: peaks[0],
            p50: value(0.5),
            p90: value(0.9),
            max: peaks.at(-1),
          },
          samples,
          rotor,
          quiet,
        },
    null,
    2,
  ),
)
