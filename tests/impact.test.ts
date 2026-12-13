import { it, expect } from 'vitest'
import {
  EventWindow,
  classifyImpact,
  impactThresholds,
  presentationEvents,
  consequence,
} from '../src/impactPresentation'
import type { ImpactEvent, ReplayFrame } from '../src/shared'
import { presets } from '../src/content'
const e: ImpactEvent = {
  kind: 'impact',
  id: '69.0',
  tick: 69,
  part: 'P15',
  robot: 0,
  attacker: 1,
  p: [1, 2, 3],
  n: [1, 0, 0],
  impulse: 1913,
  damage: 0,
}
it('rates protected contacts by measured J, separates sustained loads from critical events', () => {
  expect(classifyImpact(e)).toEqual({ band: 'heavy', critical: false })
  expect(classifyImpact({ ...e, impulse: impactThresholds.medium }).band).toBe('medium')
  expect(classifyImpact({ ...e, impulse: impactThresholds.medium - 1 }).band).toBe('light')
  for (const kind of ['heat', 'crush', 'wear', 'other'])
    expect(classifyImpact({ ...e, kind }).band).toBeNull()
  expect(classifyImpact({ ...e, kind: 'detach', impulse: 0 })).toEqual({ band: null, critical: true })
})
it('keeps independent contacts and detach, combines the duplicate sides of a burst', () => {
  const b = { ...e, id: '69.1', robot: 1, attacker: 0 },
    lost = { ...e, id: '69.2', kind: 'detach' }
  const other = { ...e, id: '69.3', p: [1, 2, 4] as ImpactEvent['p'] }
  const originals = [e, b, lost, e, other]
  expect(presentationEvents(originals)).toEqual([e, lost, other])
  expect(originals.length).toBe(5)
})
it('deduplicates input until the next session or playback pass', () => {
  const window = new EventWindow()
  expect(window.take([e, e], 70)).toEqual([e])
  expect(window.take([e], 71)).toEqual([])
  window.reset()
  expect(window.take([e], 72)).toEqual([e])
})
it('requires an actual failure for HUD feedback even if a peak is large', () => {
  const f = { robots: [{ parts: [{ id: e.part, hp: 1, detached: false }] }], tick: e.tick } as ReplayFrame
  expect(consequence([e], f, presets[1], 0)).toBeUndefined()
  f.robots[0].parts[0].detached = true
  expect(consequence([{ ...e, kind: 'detach', impulse: 0 }], f, presets[1], 0)?.kind).toBe('weapon')
})
it('promotes a confirmed separation and aggregates failures without mirrored alerts', () => {
  const f = {
    robots: [
      {
        parts: [
          { id: 'P06', hp: 0, function: 0, detached: true },
          { id: e.part, hp: 0.05, function: 0, detached: false },
        ],
      },
    ],
    tick: e.tick,
  } as ReplayFrame
  const tyre = { ...e, part: 'P06', damage: 0.45 }
  const separation = { ...tyre, kind: 'detach', damage: 0 }
  const wheel = consequence([tyre, separation], f, presets[1], 0)
  expect(wheel?.event).toBe(separation)
  const fault = consequence([{ ...e, damage: 0.03 }], f, presets[1], 0, wheel)
  expect(fault?.kind).toBe('weapon')
  expect(consequence([separation], f, presets[1], 0, fault)).toBe(fault)
})
