import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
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
  return { ctx, mix, bot, frame, play, loops, setValueAtTime, ramp: param.linearRampToValueAtTime }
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
  it('uses distinct contact bands at measured thresholds and ducks only for heavy contacts', async () => {
    const { mix, frame, play, ramp } = rig()
    await Promise.all((mix as unknown as { pending: Map<string, Promise<void>> }).pending.values())
    mix.update(frame(1))
    ramp.mockClear()
    for (const [i, impulse] of [54, 55, 299, 300].entries()) {
      const tick = i * 6 + 2
      mix.update(frame(tick, [{ ...hit('impact', 'strike' + i, tick), impulse }]))
      expect(ramp).toHaveBeenCalledTimes(impulse === 300 ? 1 : 0)
    }
    const hits = play.mock.calls.map(([name]) => name).filter((name) => /^(light|medium|heavy)/.test(name))
    expect(hits.map((name) => name.slice(0, -1))).toEqual(['light', 'medium', 'medium', 'heavy'])
    expect(hits[1]).not.toBe(hits[2])
  })
  it('sustains a single shell crunch under normal pressure with no slip or repeated volume dips', async () => {
    const { mix, frame, bot, play, loops, ramp, ctx } = rig()
    await Promise.all((mix as unknown as { pending: Map<string, Promise<void>> }).pending.values())
    Object.assign(bot, { w: [0, 0, 0], v: [0, 0, 0], com: [0, 0, 0] })
    mix.update(frame(1))
    ramp.mockClear()
    mix.update(frame(2, [hit('crush', 'none')]))
    expect(loops.has('crush')).toBe(false)
    const pressure = { ...hit('crush', 'panel', 3), damage: 0.006 }
    mix.update(frame(3, [pressure, { ...pressure, id: 'other', damage: 0.001 }]))
    expect(loops.has('crush')).toBe(true)
    expect(loops.has('scrape')).toBe(false)
    ctx.currentTime += 0.1
    mix.update(frame(10, [{ ...pressure, id: 'next', tick: 10 }]))
    ctx.currentTime += 0.1
    mix.update(frame(16, [pressure]))
    expect(loops.has('crush')).toBe(true)
    expect(play.mock.calls.filter(([name]) => name === 'crush')).toHaveLength(1)
    expect(ramp).not.toHaveBeenCalled()
    ctx.currentTime += 0.08
    mix.update(frame(21))
    expect(loops.has('crush')).toBe(false)
  })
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
  it('keeps rotor phase through short stalls and releases silent voices after a sustained stop', async () => {
    const { ctx, mix, bot, frame, play, loops } = rig()
    await Promise.all((mix as unknown as { pending: Map<string, Promise<void>> }).pending.values())
    for (let tick = 1; tick <= 10; tick++) {
      ctx.currentTime += 0.04
      bot.parts[1].rpm = tick % 2 ? 95 : 0
      mix.update(frame(tick))
    }
    expect(play.mock.calls.filter(([name]) => name.startsWith('rotor'))).toHaveLength(2)
    ctx.currentTime += 0.2
    mix.update(frame(22))
    expect(loops.has('rotorLow')).toBe(false)
    expect(loops.has('rotorHigh')).toBe(false)
  })
  it('leaves music level unchanged for silent hits and limits concurrent copies of one recording', async () => {
    const { mix, frame, play, ramp } = rig()
    await Promise.all((mix as unknown as { pending: Map<string, Promise<void>> }).pending.values())
    mix.update(frame(1))
    ramp.mockClear()
    mix.options.effects = 0
    mix.update(frame(2, [hit('impact', 'silent')]))
    expect(ramp).not.toHaveBeenCalled()
    mix.options.effects = 0.75
    mix.update(frame(12, [hit('impact', 'near', 12)]))
    expect(ramp).toHaveBeenCalledTimes(1)
    expect(ramp.mock.calls[0][0]).toBeLessThan(1)
    expect(ramp.mock.calls[0][0]).toBeGreaterThan(0.7)
    for (const tick of [18, 24, 30]) mix.update(frame(tick, [hit('landing', 'touch' + tick, tick)]))
    const landings = play.mock.results.filter((r, i) => play.mock.calls[i][0] === 'landing' && r.value)
    expect(landings).toHaveLength(2)
  })
  it('keeps the local manifest complete and sample boundaries continuous', () => {
    const manifest = JSON.parse(readFileSync('public/audio-manifest.json', 'utf8'))
    const uses = new Set([...manifest.sources.flatMap((s: { uses: string[] }) => s.uses)])
    const notices = readFileSync('public/THIRD_PARTY_NOTICES.txt', 'utf8')
    for (const source of manifest.sources) {
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(notices).toContain(source.url)
      expect(notices).toContain(source.author)
      expect(notices).toContain(source.licenseURL)
      if (source.uses.includes('ambient') || source.uses.includes('combat')) {
        expect(source.license).toBe(source.uses.includes('ambient') ? 'CC-BY-4.0' : 'CC0-1.0')
        expect(notices).toContain(source.credit)
        expect(notices).toContain(source.changes)
      } else if (source.uses.some((name: string) => /^(crush|light|medium|heavy)/.test(name))) {
        expect(source.license).toBe('CC-BY-SA-3.0')
        expect(source.archiveSHA256).toMatch(/^[0-9a-f]{64}$/)
        expect(source.file).toMatch(/^sounds\/crash\/(\d\d|scrap)\.wav$/)
        expect(notices).toContain(source.credit)
        expect(notices).toContain(source.changes)
        for (const name of source.uses) expect(notices).toContain(name + '.wav')
      } else expect(source.license).toBe('CC0-1.0')
    }
    for (const line of manifest.crashCredits) expect(notices).toContain(line)
    expect(notices).toContain('https://www.facebook.com/BogartVGM/')
    const files = readdirSync('public/audio').filter((f) => !f.startsWith('.'))
    expect([...uses].sort()).toEqual(files.map((f) => f.split('.')[0]).sort())
    const hits = files.filter((f) => /^(light|medium|heavy)/.test(f))
    const hashes = hits.map((f) =>
      createHash('sha256')
        .update(readFileSync('public/audio/' + f))
        .digest('hex'),
    )
    expect(new Set(hashes).size).toBe(9)
    expect(uses.has('crush')).toBe(true)
    for (const file of files.filter((f) => /^(motor|rotor|scrape|crush|steam|alarm)/.test(f))) {
      const data = readFileSync('public/audio/' + file)
      const start = data.indexOf('data') + 8
      expect(start).toBeGreaterThan(8)
      expect(Math.abs(data.readInt16LE(start) - data.readInt16LE(data.length - 2))).toBeLessThan(64)
    }
  })
})
