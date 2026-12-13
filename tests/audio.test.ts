import { describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { Contacts, slip, strength, tier } from '../src/impact'
import type { ImpactEvent, MatchConfig, ReplayFrame, RobotRuntime } from '../src/shared'
import { Soundtrack, provisional } from '../src/audio'
import { perTickPeaks } from '../docs/a0/baseline.json'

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

// Web Audio stand-in: every node accepts any call, connect() chains, numbers read as 0.
const node = (): unknown =>
  new Proxy(function () {}, {
    get: (_, k) =>
      k === 'connect'
        ? (d: unknown) => d
        : k === Symbol.toPrimitive
          ? () => 0
          : k === 'state'
            ? 'running'
            : node(),
    apply: () => node(),
    set: () => true,
  })
const bot = (p: number, out = ''): RobotRuntime =>
  ({
    p: [p, 0, 0],
    v: [0, 0, 0],
    w: [0, 0, 0],
    com: [p, 0, 0],
    mass: 100,
    power: 0,
    temp: 20,
    out,
    parts: [],
  }) as unknown as RobotRuntime
const frame = (tick: number, events: ImpactEvent[], robots = [bot(0), bot(3)]) =>
  ({ tick, robots, hazards: [], events, gravity: 9.81, done: false, winner: -1 }) as ReplayFrame
const config = { id: 'm1', robots: [{ parts: [] }, { parts: [] }] } as unknown as MatchConfig

function mixer(kind: 'play' | 'replay' = 'play') {
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        return node() as object
      }
    },
  )
  vi.stubGlobal('fetch', () => Promise.reject(Error('offline')))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const sound = new Soundtrack({ music: 1, effects: 1, ui: 1 } as never)
  sound.unlock()
  sound.session(kind, config)
  const play = vi.spyOn(sound as never as { play: (name: string) => unknown }, 'play')
  play.mockImplementation(() => ({
    source: node(),
    gain: node(),
    pan: node(),
    bus: 'effects',
    ending: false,
  }))
  const names = () =>
    play.mock.calls.map((c) => c[0]).filter((n) => !/^(motor|rotor|steam|alarm|ambient|combat)/.test(n))
  return { sound, names, play }
}

describe('soundtrack contract (A0 §3–4)', () => {
  it('takes provisional layer bounds from baseline.json', () => {
    const { sound } = mixer()
    expect(provisional).toEqual({ medium: perTickPeaks.p50, heavy: perTickPeaks.p90 })
    const at = (impulse: number) => sound.layer({ ...hit, impulse })
    expect(
      [perTickPeaks.p50 - 0.01, perTickPeaks.p50, perTickPeaks.p90 - 0.01, perTickPeaks.p90].map(at),
    ).toEqual(['light', 'medium', 'medium', 'heavy'])
    sound.bounds = { medium: 1, heavy: 2 }
    expect(at(1.5)).toBe('medium')
  })
  it('plays an id once per pass, merges mirror sides, keeps detach distinct', () => {
    const { sound, names } = mixer()
    const mirror = { ...hit, id: '7.1', robot: 1, attacker: 0 }
    const detach = { ...hit, id: '7.2', kind: 'detach' }
    const events = [hit, mirror, detach]
    sound.update(frame(7, events))
    expect(events).toEqual([hit, mirror, detach])
    sound.update(null)
    sound.update(frame(8, [hit, mirror]))
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(1)
    expect(names().filter((n) => n === 'debris')).toHaveLength(1)
    sound.session('play', { ...config, id: 'm2' })
    sound.update(frame(7, [hit]))
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(2)
  })
  it('starts a new pass on seek without catching up the skipped part', () => {
    const { sound, names } = mixer('replay')
    sound.update(frame(7, [hit]))
    sound.update(frame(400, [{ ...hit, id: '400.0', tick: 400 }]))
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(1)
    sound.update(frame(7, [hit]))
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(1)
    sound.update(frame(8, [hit]))
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(2)
  })
  it('drops stale events, sustains crush/wear without attacks, null clears combat loops', () => {
    const { sound, names } = mixer()
    sound.update(frame(100, [hit]))
    sound.update(
      frame(101, [{ ...hit, id: '101.0', tick: 101, kind: 'crush' }], [{ ...bot(0), v: [6, 0, 0] }, bot(3)]),
    )
    expect(names().filter((n) => /^(light|medium|heavy)/.test(n))).toHaveLength(0)
    expect((sound as never as { loops: Map<string, unknown> }).loops.has('scrape')).toBe(true)
    sound.update(null)
    expect((sound as never as { loops: Map<string, unknown> }).loops.size).toBe(0)
  })
  it('critical on out → core even at J = 0, never win/loss from the frame', () => {
    const { sound, names } = mixer()
    sound.update(frame(1, []))
    sound.update({ ...frame(2, []), done: true, winner: 0, robots: [bot(0), bot(3, 'core')] })
    expect(names()).toEqual(['debris'])
  })
})
