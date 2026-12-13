// Offline integrity checks for the A0 handoff, run from any working directory.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const read = (file) => readFileSync(new URL(file, import.meta.url))
const baseline = JSON.parse(read('baseline.json'))
const { trace, clip, pause, sessions, errors } = JSON.parse(read('browser.json'))
const fixtures = JSON.parse(gunzipSync(read('frames.json.gz')))
const doc = read('../POLISH_INTERFACES.md').toString()
const examples = [...doc.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]))
const { samples, rotor, quiet, perTickPeaks } = baseline
const frame = (match, tick) => fixtures[match].frames.find((f) => f.tick === tick)
const getPart = (f, i, id) => f.robots[i].parts.find((p) => p.id === id)
assert.equal(baseline.runs.length, 5)
for (const run of baseline.runs) {
  assert.ok(run.done)
  assert.equal(run.seconds, run.ticks / 60)
}
for (const [id, { config, frames }] of Object.entries(fixtures)) {
  assert.equal(id, config.id)
  for (const f of frames) {
    assert.equal(config.robots.length, f.robots.length)
    for (const [i, b] of f.robots.entries()) {
      assert.deepEqual(
        b.parts.map((p) => p.id),
        config.robots[i].parts.map((p) => p.id),
      )
    }
    for (const [i, e] of f.events.entries()) {
      assert.equal(e.id, String(f.tick) + '.' + i)
      assert.equal(f.tick, e.tick)
      assert.ok(getPart(f, e.robot, e.part))
      assert.ok(e.attacker === -1 || f.robots[e.attacker])
      assert.ok(e.impulse >= 0 && e.damage >= 0 && e.damage <= 1)
    }
  }
}
assert.deepEqual(examples[0], [samples.light.event, samples.impact.event, samples.detach.event])
assert.deepEqual(examples[1], rotor.part)
for (const key of ['light', 'impact', 'detach', 'indirect', 'wear', 'crush', 'contact']) {
  const { match, event } = samples[key]
  assert.deepEqual(
    frame(match, event.tick).events.find((e) => e.id === event.id),
    event,
  )
}
assert.ok(samples.light.event.impulse < perTickPeaks.p50)
assert.ok(
  samples.contact.event.impulse >= perTickPeaks.p50 && samples.contact.event.impulse < perTickPeaks.p90,
)
assert.ok(samples.impact.event.impulse >= perTickPeaks.p90)
assert.equal(samples.indirect.event.impulse, 0)
assert.equal(samples.indirect.after.hp, 1)
assert.ok(samples.indirect.after.detached)
assert.deepEqual(getPart(frame(rotor.match, rotor.tick), rotor.robot, rotor.spec.id), rotor.part)
assert.deepEqual(quiet.frame, frame(quiet.match, quiet.frame.tick))
assert.deepEqual(quiet.frame.events, [])
assert.equal(pause.start, pause.after600ms)
for (const k of ['play-paused', 'replay-paused', 'finish']) assert.deepEqual(trace[k].args, [null, 0, 1])
assert.deepEqual(trace['play-event'].args[0].events, trace['replay-event'].args[0].events)
assert.equal(trace['play-event'].args[0].events.length, 4)
assert.equal(read('duel.webm').length, clip.bytes)
assert.ok(clip.rmsLeft > 0 && clip.audioSeconds > 0)
assert.ok(sessions.length === 2 && sessions.every((s) => s.stats.frame.n > 0 && s.stats.step.n > 0))
assert.deepEqual(errors, [])
console.log(
  'A0 verified: 5 duels, ' +
    Object.values(fixtures).flatMap((v) => v.frames).length +
    ' snapshots, event examples, rotor, pause, replay, browser metrics and clip size.',
)
