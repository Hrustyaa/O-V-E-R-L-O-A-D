import { describe, it, expect } from 'vitest'
import { presets } from '../src/content'
import { staticBalance } from '../src/vision'
import { freshProfile, missing } from '../src/workshop/economy'
import { analyze, extent } from '../src/workshop/graph'
import { activeMounts, alternatives } from '../src/workshop/mounts'
import {
  axisStep,
  component,
  initialPlacement,
  placementError,
  previewParts,
  proposed,
  spin,
} from '../src/workshop/placement'

describe('workshop previews', () => {
  it('derives exact face marks from the real graph without charging, installing or editing', () => {
    const profile = freshProfile()
    const bp = profile.current
    const before = structuredClone(profile)
    const ghost = { moving: false, part: initialPlacement(bp, component('light')) }
    const candidate = proposed(bp, ghost)
    const marks = activeMounts(candidate, previewParts(ghost, false))
    expect(marks.length).toBeGreaterThan(0)
    expect(placementError(candidate, ghost, false, false)).toBeUndefined()
    expect(missing(profile, candidate).light).toBe(1)
    const now = staticBalance(analyze(candidate))
    const prev = staticBalance(analyze(bp))
    expect(now.mass - prev.mass).toBe(3)
    expect(now.com).not.toEqual(prev.com)
    expect(now.margin).toBeDefined()
    for (const { p, axis, active } of marks) {
      const k = axis.findIndex((n) => n !== 0)
      expect(active).toBe(true)
      expect(Math.hypot(...axis)).toBeCloseTo(1)
      expect(ghost.part.p[k] - p[k]).toBe((axis[k] * extent(ghost.part)[k]) / 2)
      expect(
        candidate.connections.some((c) => c.p === p && (c.a === ghost.part.id || c.b === ghost.part.id)),
      ).toBe(true)
    }
    const overlap = { ...ghost, part: axisStep(ghost.part, 1, -1) }
    expect(placementError(proposed(bp, overlap), overlap, false, false)).toBe('overlap')
    expect(profile).toEqual(before)
  })
  it('offers alternate mounts only when the editor will accept them, including rotated and mirrored previews', () => {
    const bp = presets[1]
    for (const reflect of [false, true]) {
      for (const item of [component('light'), spin(component('brace'), 0), component('wheel')]) {
        const ghost = { moving: false, part: item }
        const options = alternatives(bp, ghost, reflect, false)
        if (item.type === 'light' || item.type === 'brace') expect(options.length).toBeGreaterThan(1)
        expect(options.length).toBeLessThanOrEqual(6)
        for (const { position, mark } of options) {
          const trial = { ...ghost, part: { ...item, p: position } }
          const candidate = proposed(bp, trial, reflect)
          expect(placementError(candidate, trial, reflect, false)).toBeUndefined()
          expect(activeMounts(candidate, [trial.part])).toContainEqual({ ...mark, active: true })
        }
      }
    }
  })
  it('never advertises a second core as a legal mount and handles an empty draft', () => {
    expect(alternatives(presets[1], { moving: false, part: component('core') }, false, false)).toEqual([])
    expect(staticBalance(analyze({ ...presets[1], parts: [], connections: [] })).margin).toBeUndefined()
  })
})
