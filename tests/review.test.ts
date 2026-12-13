import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { analyzeStrike, explain, takeReview, offerReview } from '../src/ui/review'
import { collectCues, timeline, seek, type Recording } from '../src/replay'
const original = JSON.parse(gunzipSync(readFileSync('docs/a0/frames.json.gz')).toString())['a0-17']
const clip: Recording = { ...original, version: 1, date: 0, player: 0 }
it('separates a severed load path from shell loss without inventing a contact', () => {
  const a = analyzeStrike(clip, 1, 'P10')!
  expect(a.lost).toBe(true)
  expect(a.before?.state.hp).toBe(1)
  expect(a.after?.state.hp).toBe(1)
  expect(a.link?.health).toBe(0)
  expect(a.contact).toBeUndefined()
  expect(explain(a, 'ru').finding).toContain('уцелела')
})
it('follows the recorded wheel and rotor on their own side and uses source coordinates', () => {
  for (const [id, cat, tick] of [
    ['P07', 'wheel', 496],
    ['P15', 'rotor', 69],
  ] as const) {
    const a = analyzeStrike(clip, 0, id)!
    expect(a.def.cat).toBe(cat)
    expect(a.after?.tick).toBe(tick)
    expect(a.contact?.kind).toBe('impact')
    expect(a.contact?.p).not.toEqual(a.event.p)
    expect(a.event.impulse).toEqual(a.contact?.impulse)
  }
  expect(analyzeStrike(clip)?.event.tick).toBe(687)
})
it('uses measured contact without shell damage or a known opponent', () => {
  const a = analyzeStrike(clip, 1, 'P14')!
  expect(a.contact?.attacker).toBe(-1)
  expect(a.lost).toBe(false)
  expect(a.event.damage).toBe(0)
  expect(explain(a, 'en').finding).toContain('No shell damage')
})
it('never reconstructs missing keys or mounts in legacy v1', () => {
  const f = structuredClone(clip.frames[3])
  Reflect.deleteProperty(f.robots[0], 'connections')
  const a = analyzeStrike({ ...clip, frames: [f] }, 0)!
  expect(a.before).toBeUndefined()
  expect(a.link).toBeUndefined()
  expect(a.after?.state.hp).toBe(0)
})
it('returns normal replay when no event was recorded at surrender or timeout', () => {
  for (const reason of ['surrender', ''] as const) {
    const f = structuredClone(clip.frames[0])
    f.robots[0].out = reason
    f.done = true
    f.tick = clip.config.duration * 60
    expect(analyzeStrike({ ...clip, frames: [f] })).toBeUndefined()
  }
})
it('does not change the recording on scrub and hands a note only to the right build once', () => {
  const prev = JSON.stringify(clip)
  for (const tick of [687, 69, 772, 1, 69.5]) seek(clip, tick)
  const bp = clip.config.robots[0]
  offerReview(bp, analyzeStrike(clip, 0), 'ru')
  expect(takeReview({ ...bp, id: 'unrelated' })).toBeUndefined()
  offerReview(bp, analyzeStrike(clip, 0), 'ru')
  expect(takeReview(bp)?.part).toBe(analyzeStrike(clip, 0)?.spec.id)
  expect(takeReview(bp)).toBeUndefined()
  expect(JSON.stringify(clip)).toEqual(prev)
})

it('delivers contacts on source ticks at 0.25× and 2×, never after a seek past the contact', () => {
  const event = { ...clip.frames[3].events[0], tick: 61 }
  const later = { ...event, tick: 63, id: 'later' }
  const r = { ...clip, frames: [clip.frames[1], { ...clip.frames[2], events: [later, event, event] }] }
  const keys = timeline(r)
  expect(keys.map((k) => k.tick)).toEqual([61, 63])
  const out: (typeof event)[] = []
  collectCues(keys, 60, 60.75, out)
  expect(out).toHaveLength(0)
  collectCues(keys, 60.75, 61, out)
  expect(out).toEqual([event])
  collectCues(keys, 61, 68, out)
  expect(out).toEqual([event, later])
  const after: (typeof event)[] = []
  collectCues(keys, 65, 68, after)
  collectCues(keys, 68, 60, after)
  expect(after).toHaveLength(0)
  collectCues(keys, 60, 64, after)
  expect(after).toEqual([event, later])
  expect(r.frames[1].events).toEqual([later, event, event])
})
