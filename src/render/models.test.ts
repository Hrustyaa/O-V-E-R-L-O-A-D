import { describe, expect, it } from 'vitest'
import * as T from 'three'
import { catalog } from '../catalog'
import type { PartInstance } from '../shared'
import { machinePart } from './machines'
import { indent } from './rig'

function sample(type: string): PartInstance {
  return { id: 'sample', type, p: [0, 0, 0], rot: [0, 0, 0] }
}

describe('procedural geometry', () => {
  it('fits each catalogue envelope at both detail settings, including closed GPU index ranges', () => {
    expect(catalog).toHaveLength(50)
    for (const def of catalog)
      for (const detail of [true, false]) {
        const jaws = ['claw', 'arm'].includes(def.id) ? [-1, 1] : [0]
        for (const hand of jaws) {
          const geo = machinePart(sample(def.id), '#e45721', detail, hand)
          const n = geo.attributes.position.count
          for (const attr of Object.values(geo.attributes)) {
            expect(attr.count, def.id).toBe(n)
            expect(attr.array.every(Number.isFinite), def.id).toBe(true)
          }
          expect(
            geo.index?.array.every((j) => j < n),
            def.id,
          ).toBe(true)
          geo.computeBoundingBox()
          const { min, max } = geo.boundingBox!
          const origin = [hand * def.size[0] * 0.42, 0, hand ? def.size[2] * 0.45 : 0]
          for (let j = 0; j < 3; j++) {
            const tolerance = hand ? 0.064 : 0.011
            expect(max.getComponent(j) + origin[j], def.id).toBeLessThanOrEqual(def.size[j] * 0.5 + tolerance)
            expect(min.getComponent(j) + origin[j], def.id).toBeGreaterThanOrEqual(
              -def.size[j] * 0.5 - tolerance,
            )
          }
          geo.dispose()
        }
      }
  })
  it('local plastic displacement is independent per instance and reversible on replay seek', () => {
    const first = machinePart(sample('plate'), '#ff5b12', true)
    const second = machinePart(sample('plate'), '#ff5b12', true)
    const original = second.attributes.position.array
    const now = first.attributes.position.array
    const saved = original.slice()
    const hit = { p: [0, 0.123, 0], n: [0, -1, 0], depth: 0.07, radius: 0.26 } as const
    const deform = () => indent(first, [{ ...hit, p: [...hit.p], n: [...hit.n] }], 0.25)
    deform()
    let changed = 0
    for (let i = 0; i < original.length; i += 3) {
      if (now[i + 1] === original[i + 1]) continue
      expect(Math.abs(now[i + 1] - original[i + 1])).toBeLessThan(0.091)
      expect(Math.hypot(original[i], original[i + 2])).toBeLessThan(hit.radius)
      changed++
    }
    expect(changed).toBeGreaterThan(5)
    const deformed = now.slice()
    expect(original.every((x, i) => x === saved[i])).toBe(true)
    indent(first, [], 0.25)
    expect(now.every((x, i) => x === saved[i])).toBe(true)
    deform()
    expect(now.every((x, i) => x === deformed[i])).toBe(true)
    first.dispose()
    second.dispose()
  })
})
