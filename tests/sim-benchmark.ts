/** Run with node --import tsx tests/sim-benchmark.ts. CPU timings include snapshot creation. */
import { performance } from 'node:perf_hooks'
import { presets } from '../src/content'
import { initPhysics, Simulation } from '../src/sim'

await initPhysics()
let ticks = 0,
  total = 0,
  peakBodies = 0,
  peakColliders = 0,
  clamps = 0,
  worstP95 = 0,
  maxContacts = 0
for (let arena = 1; arena <= 24; arena++) {
  const world = new Simulation({
    id: 'benchmark',
    mode: 'ffa',
    seed: 600 + arena,
    difficulty: 1,
    arena,
    duration: 36,
    robots: [presets[1], presets[4], presets[9], presets[11]],
  })
  try {
    let hits = 0
    const samples = []
    while (!world.done) {
      const start = performance.now()
      world.step([])
      const frame = world.frame()
      const elapsed = performance.now() - start
      samples.push(elapsed)
      total += elapsed
      ticks++
      hits += frame.events.length
      const stats = world.stats
      peakBodies = Math.max(peakBodies, stats.bodies)
      peakColliders = Math.max(peakColliders, stats.colliders)
      maxContacts = Math.max(maxContacts, stats.contacts)
    }
    const p95 = samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)]
    worstP95 = Math.max(worstP95, p95)
    clamps += world.clamps
    console.log({ arena, tick: world.tick, winner: world.winner, hits, p95 })
  } finally {
    world.dispose()
  }
}
console.log({
  node: process.version,
  ticks,
  meanMs: total / ticks,
  worstP95,
  peakBodies,
  peakColliders,
  maxContacts,
  clamps,
})
