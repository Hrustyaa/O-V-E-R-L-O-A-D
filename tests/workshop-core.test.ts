import { describe, expect, it } from 'vitest'
import { book, roll, type Transaction } from '../src/workshop/ledger'
import { hull, margin } from '../src/workshop/stability'

describe('support polygon', () => {
  it('measures inside and outside against true edges, ignoring interior samples', () => {
    const base = hull([
      { x: 1, z: 2 },
      { x: 0, z: 0 },
      { x: -1, z: 2 },
      { x: 1, z: -2 },
      { x: -1, z: -2 },
      { x: 1, z: 2 },
    ])
    expect(base.length).toBe(4)
    expect(margin(base, { x: 0.1, z: 0.3 })).toBeCloseTo(0.9)
    expect(margin(base, { x: 1.5, z: 2.5 })).toBeCloseTo(-Math.SQRT1_2)
  })
})

describe('workshop journal', () => {
  it('counts a repeated purchase exactly once after serialization', () => {
    const wallet = { credits: 50, demo: false, transactions: [] as Transaction[], count: 0 }
    const purchase = (draft: typeof wallet) => {
      draft.count++
      return { kind: 'buy' as const, delta: -45 }
    }
    book(wallet, 'purchase', purchase)
    const restored = JSON.parse(JSON.stringify(wallet))
    book(restored, 'purchase', purchase)
    expect(restored).toEqual({
      credits: 5,
      demo: false,
      count: 1,
      transactions: [{ id: 'purchase', kind: 'buy', delta: -45 }],
    })
    expect(() => book(restored, 'other', purchase)).toThrow('credits')
    expect(restored.count).toBe(1)
    restored.demo = true
    expect(() => book(restored, 'third', purchase)).toThrow('demo')
  })
  it('samples a valid slot and refuses empty pools', () => {
    expect(() => roll(0)).toThrow()
    for (const n of [1, 3, 8, 50]) expect(roll(n)).toBeLessThan(n)
  })
})
