import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { Soundtrack } from '../src/audio'
import type { MatchConfig, ReplayFrame, ImpactEvent, RobotRuntime } from '../src/shared'
import { loadOptions } from '../src/input'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function rig() {
  const setValueAtTime = vi.fn()
  // Firefox 162 lacks cancelAndHoldAtTime. Exercise the fallback on every transition.
  const param = {
    value: 0,
    cancelScheduledValues: vi.fn(),
    setValueAtTime,
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  }
  const node = () => ({
    connect: (x: unknown) => x,
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    gain: param,
    playbackRate: param,
    pan: param,
    attack: param,
    release: param,
    threshold: param,
    ratio: param,
    knee: param,
  })
  const ctx = {
    currentTime: 1,
    createGain: node,
    createWaveShaper: node,
    createDynamicsCompressor: node,
    createStereoPanner: node,
    createBufferSource: node,
    decodeAudioData: async () => ({}),
  }
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        return ctx
      }
    },
  )
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }))
  vi.stubGlobal('localStorage', { getItem: () => null })
  const mix = new Soundtrack(loadOptions())
  mix.unlock()
  mix.session('play', {
    id: 'audio',
    robots: [
      {
        parts: [
          { id: 'drive', type: 'motor' },
          { id: 'blade', type: 'horizontal' },
        ],
      },
    ],
  } as MatchConfig)
  const play = vi.spyOn(
    mix as unknown as { play: (name: string, level: number, bus: string, pan?: number) => unknown },
    'play',
  )
  const bot = {
    p: [0, 0, 0],
    power: 8200,
    mass: 120,
    temp: 24,
    out: '',
    parts: [
      { id: 'drive', function: 1, active: true },
      { id: 'blade', function: 1, rpm: 330, active: true },
    ],
  } as unknown as RobotRuntime
  const frame = (tick: number, events: ImpactEvent[] = [], done = false) =>
    ({ tick, events, done, robots: [bot], hazards: [] }) as unknown as ReplayFrame
  const loops = (mix as unknown as { loops: Map<string, unknown> }).loops
  return { mix, bot, frame, play, loops, setValueAtTime }
}
const hit = (kind: string, id: string, tick = 2): ImpactEvent => ({
  kind,
  id,
  tick,
  robot: 0,
  attacker: -1,
  part: 'blade',
  damage: 0,
  p: [1, 0, 0],
  n: [0, 1, 0],
  impulse: 450,
})

describe('release audio', () => {
  it('deduplicates fracture clusters including failure and waits for a measured landing', () => {
    const { mix, bot, frame, play } = rig()
    mix.update(frame(1))
    bot.out = 'core'
    const batch = [hit('impact', 'a'), hit('detach', 'b'), hit('detach', 'c')]
    mix.update(frame(2, batch), 0, 1, [-1, 0, 0])
    mix.update(frame(3, batch))
    const names = () => play.mock.calls.map((c) => c[0])
    expect(names().filter((n) => n === 'debris')).toHaveLength(1)
    const hits = play.mock.calls.filter((c) => c[0].startsWith('heavy'))
    expect(hits).toHaveLength(1)
    expect(hits[0][3]).toBeLessThan(0)
    expect(names()).not.toContain('landing')
    mix.update(frame(12, [hit('landing', 'd', 12)], true))
    expect(names().filter((n) => n === 'landing')).toHaveLength(1)
  })
  it('keeps loop sources during coast, releases failed drive, fades on pause and starts once on resume', async () => {
    const { mix, bot, frame, play, loops, setValueAtTime } = rig()
    await Promise.all((mix as unknown as { pending: Map<string, Promise<void>> }).pending.values())
    mix.update(frame(1))
    const rotor = loops.get('rotorLow')
    expect(rotor).toBeDefined()
    expect(loops.has('motorLow')).toBe(true)
    bot.parts[0].function = 0
    bot.parts[1].active = false
    mix.update(frame(2))
    expect(loops.get('rotorLow')).toBe(rotor)
    expect(loops.has('motorLow')).toBe(false)
    bot.parts[1].detached = true
    mix.update(frame(3))
    expect(loops.size).toEqual(0)
    bot.parts[0].function = 1
    mix.update(frame(4))
    mix.update(null)
    expect(loops.size).toEqual(0)
    expect(setValueAtTime).toHaveBeenCalled()
    mix.update(frame(5))
    mix.update(frame(6))
    expect(play.mock.calls.filter((c) => c[0] === 'motorLow')).toHaveLength(3)
  })
  it('keeps the local manifest complete and sample boundaries continuous', () => {
    const manifest = JSON.parse(readFileSync('public/audio-manifest.json', 'utf8'))
    const uses = new Set([
      ...manifest.originals.split(', '),
      ...manifest.sources.flatMap((s: { uses: string[] }) => s.uses),
    ])
    const files = readdirSync('public/audio').filter((f) => !f.startsWith('.'))
    expect([...uses].sort()).toEqual(files.map((f) => f.split('.')[0]).sort())
    for (const file of files.filter((f) => /^(motor|rotor|scrape|steam|alarm)/.test(f))) {
      const data = readFileSync('public/audio/' + file)
      const start = data.indexOf('data') + 8
      expect(start).toBeGreaterThan(8)
      expect(Math.abs(data.readInt16LE(start) - data.readInt16LE(data.length - 2))).toBeLessThan(64)
    }
  })
})
