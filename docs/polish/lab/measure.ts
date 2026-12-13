// Isolated pair comparisons using the ordinary lab, controller commands and imported blueprints.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { idle, type RobotBlueprint } from '../../../src/shared'
import { parts } from '../../../src/catalog'
import { initPhysics, Simulation } from '../../../src/sim'
import { analyze, parseBlueprint, validate } from '../../../src/workshop/graph'
import { readFile } from '../../../src/workshop/files'
import { Recorder, sample } from '../../../src/replay'

async function load(id: string) {
  const file = id + '.json'
  const raw = readFileSync(new URL(file, import.meta.url), 'utf8')
  const data = await readFile(new File([raw], file, { type: 'application/json' }))
  const bp = parseBlueprint(data)
  assert.deepEqual(data, bp, 'Import must reconstruct exactly the same geometry and graph')
  assert.deepEqual(validate(bp), [])
  return bp
}

const [center, offset, panel, armor] = await Promise.all(
  ['mass-center', 'mass-offset', 'shield-panel', 'shield-armor'].map(load),
)
const moved = structuredClone(center.parts)
moved.find((p) => p.id === 'P16')!.p[0] = 0.5
assert.deepEqual(moved, offset.parts)
assert.equal(analyze(center).mass, analyze(offset).mass)
const topology = (bp: RobotBlueprint) => bp.connections.map(({ id, type }) => [id, type])
assert.deepEqual(topology(center), topology(offset))
const reinforced = structuredClone(panel.parts)
reinforced.find((p) => p.id === 'P15')!.type = 'armor'
assert.deepEqual(reinforced, armor.parts)
assert.deepEqual(topology(panel), topology(armor))
assert.deepEqual(parts.panel.size, parts.armor.size)
assert.equal(analyze(armor).mass - analyze(panel).mass, parts.armor.mass - parts.panel.mass)
await initPhysics()

function trial(bp: RobotBlueprint, seed: number) {
  const config = {
    id: bp.id,
    seed,
    arena: 0,
    mode: 'lab' as const,
    difficulty: 1,
    robots: [bp],
    duration: 0,
  }
  const sim = new Simulation(config)
  const recorder = new Recorder(config, 0)
  const step = (drive: number) => {
    sim.step([{ ...idle(), drive }])
    const f = sim.frame()
    recorder.take(f)
    return f
  }
  try {
    const { mass, com, hull, margin } = analyze(bp)
    recorder.take(sim.frame())
    assert.equal(Math.hypot(...sim.frame().robots[0].v), 0)
    for (let i = 0; i < 120; i++) step(0)
    const start = sim.frame().robots[0]
    const support = start.parts.filter((p) => p.load > 0).map((p) => ({ part: p.id, loadN: p.load }))
    assert.equal(support.length, 4)
    for (let i = 0; i < 60; i++) step(1)
    const run = sim.frame().robots[0]
    const at180 = sample(recorder.record.frames.find((f) => f.tick === 180)!)
    const deltaXM = run.p[0] - start.p[0]
    const forwardM = start.p[2] - run.p[2]
    assert.ok(run.parts.every((p) => p.hp === 1))
    let collision
    for (let i = 0; i < 12; i++) {
      const before = sim.frame().robots[0]
      const f = step(1)
      const hit = f.events.find((e) => e.kind === 'impact')
      if (!hit || collision) continue
      const dummy = f.hazards.find((h) => h.id === 'dummy')!
      assert.equal(hit.part, 'P15')
      assert.ok(Math.abs(hit.p[0] - dummy.p[0]) < 0.7 && Math.abs(hit.p[2] - dummy.p[2]) < 0.6)
      const bot = f.robots[0],
        part = bot.parts.find((p) => p.id === hit.part)!
      collision = {
        event: hit,
        speedBeforeMS: Math.hypot(...before.v),
        speedAfterMS: Math.hypot(...bot.v),
        hp: part.hp,
        lostHP: (1 - part.hp) * parts[bp.parts.find((p) => p.id === part.id)!.type].hp,
        detached: part.detached,
        links: bot.connections
          .filter((l) => l.a === part.id || l.b === part.id)
          .map((l) => ({ id: l.id, health: l.health })),
      }
    }
    assert.ok(collision)
    const reading = recorder.record.frames.find((f) => f.tick === 192)!
    assert.ok(reading.events.some((e) => e.id === collision.event.id))
    assert.equal(sample(reading)[5], collision.event.impulse)
    return {
      name: bp.name,
      massKg: mass,
      localComM: com,
      staticHullXZMetres: hull,
      staticMarginM: margin,
      supportAt120: support,
      tick180: { deltaXM, forwardM, speedMS: Math.hypot(...run.v) },
      collision,
      csvAt180: at180,
      csvAt192: sample(reading),
    }
  } finally {
    sim.dispose()
  }
}

const trials = [center, offset, panel, armor].map((bp) => {
  const result = trial(bp, 61)
  assert.deepEqual(trial(bp, 61), result, 'Repeatability check failed')
  assert.deepEqual(trial(bp, 8191), result, 'Lab measurements depend on the random match seed')
  return result
})
console.log(JSON.stringify(trials, null, 2))
