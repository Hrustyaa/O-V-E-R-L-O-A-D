import { describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { Contacts, slip, strength, tier } from '../src/impact'
import { Game } from '../src/engine'
import { loadOptions } from '../src/input'
import { Recorder } from '../src/replay'
import { idle, type ImpactEvent, type MatchConfig, type ReplayFrame, type RobotRuntime } from '../src/shared'
import type { Simulation } from '../src/sim'

vi.mock('../src/render', () => ({
  Stage: class {
    draw() {}
  },
}))

const hit: ImpactEvent = {
  tick: 7,
  id: '7.0',
  kind: 'impact',
  part: 'wheel',
  robot: 0,
  attacker: 1,
  p: [1, 0, 0],
  n: [0, 1, 0],
  impulse: 440,
  damage: 0.05,
}

describe('impact feedback', () => {
  it('deduplicates both sides, retaining detach and independent contacts', () => {
    const contacts = new Contacts()
    const mirror = { ...hit, id: '7.1', robot: 1, attacker: 0, part: 'frame' }
    const detach = { ...hit, id: '7.2', kind: 'detach' }
    const second: ImpactEvent = { ...hit, id: '7.3', p: [0, 0, 1] }
    expect(contacts.take([hit, mirror, detach, second], 7)).toEqual([hit, detach, second])
    expect(contacts.take([hit, mirror], 8)).toEqual([])
    expect(contacts.take([hit], 7)).toEqual([hit])
    contacts.clear()
    expect(contacts.take([hit], 7)).toEqual([hit])
  })
  it('maps impulse consistently regardless of HP loss', () => {
    expect([10, 119, 120, 439, 440, 540].map((impulse) => tier({ ...hit, impulse }))).toEqual([
      'light',
      'light',
      'medium',
      'medium',
      'heavy',
      'heavy',
    ])
    expect(strength({ ...hit, impulse: 270 })).toBe(0.5)
    expect(strength({ ...hit, impulse: 1800 })).toBe(1)
  })
  it('removes normal and common motion, retaining angular slip', () => {
    const robot = { v: [3, 7, 0], com: [0, 0, 0], w: [0, 4, 0] } as RobotRuntime
    expect(slip(hit, [robot, robot])).toBe(0)
    expect(slip(hit, [robot])).toBe(5)
  })
  it('ships local audio under 5 MB with a license entry for every file', () => {
    const credits = readFileSync('ASSET_LICENSES.md', 'utf8')
    const files = readdirSync('public/audio').filter((f) => !f.startsWith('.'))
    expect(files.reduce((n, f) => n + statSync('public/audio/' + f).size, 0)).toBeLessThanOrEqual(5000000)
    for (const f of files) expect(credits).toContain('`' + f + '`')
    for (const level of ['light', 'medium', 'heavy'])
      expect(files.filter((f) => f.startsWith(level)).length).toBeGreaterThanOrEqual(3)
  })
})

describe('local hit-stop', () => {
  it.each([true, false])('holds for 50 ms only with slow motion enabled (%s)', (slow) => {
    const target = new EventTarget()
    let draw!: FrameRequestCallback
    vi.stubGlobal('window', target)
    vi.stubGlobal('document', target)
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      draw = fn
    })
    try {
      const game = new Game(target as HTMLCanvasElement, { ...loadOptions(), slow })
      const config = { robots: [] } as unknown as MatchConfig
      game.config = config
      game.mode = 'play'
      game.recording = new Recorder(config, 0)
      game.frame = { tick: 6, events: [] } as unknown as ReplayFrame
      game.sim = {
        step: vi.fn(),
        frame: () => ({ ...game.frame, tick: game.tick + 1, events: [hit] }),
      } as unknown as Simulation
      game.tick = 6
      vi.spyOn(game.input, 'sample').mockReturnValue(idle())
      const audio = vi.spyOn(game.sound, 'update')
      draw(100)
      draw(117)
      expect(game.tick).toBe(7)
      expect(audio.mock.calls.at(-1)?.[0]?.events).toEqual([hit])
      draw(157)
      expect(game.tick).toBe(slow ? 7 : 9)
      expect(audio.mock.calls.at(-1)?.[0]?.events).toEqual([])
      draw(177)
      expect(game.lag).toBeCloseTo(slow ? 0.01 * 0.4 : 0.077 - 4 / 60, 5)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
