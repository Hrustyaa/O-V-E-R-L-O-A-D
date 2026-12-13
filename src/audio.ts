import type { Options } from './input'
import type { ImpactEvent, MatchConfig, ReplayFrame, RobotRuntime } from './shared'
import { slip, strength, tier } from './impact'
import { wheels, rotors, thrusters } from './sim/shapes'

const cues = ['click', 'count', 'start', 'win', 'loss', 'open', 'reward', 'buy']
const samples = [
  ...cues,
  'motorLow',
  'motorHigh',
  'rotorLow',
  'rotorHigh',
  'steam',
  'alarm',
  'scrape',
  'debris',
  ...['light', 'medium', 'heavy'].flatMap((level) => [1, 2, 3].map((i) => level + i)),
]
const clamp = (x: number) => Math.max(0, Math.min(1, x))
type Channel = 'music' | 'effects' | 'ui'
type Voice = {
  source: AudioBufferSourceNode | OscillatorNode
  gain: GainNode
  pan?: StereoPannerNode
  ending: boolean
}
type Loop = Voice & { source: AudioBufferSourceNode }
const limit = 28

export class Soundtrack {
  muted = false
  ctx?: AudioContext
  private buses!: Record<Channel, GainNode>
  private duck!: GainNode
  private voices = new Set<Voice>()
  private buffers = new Map<string, AudioBuffer>()
  private pending = new Map<string, Promise<void>>()
  private loops = new Map<string, Loop>()
  private types: Map<string, string>[] = []
  private generation = 0
  private track?: Loop
  private warn = false
  private scrapeUntil = 0
  private lastVariant = new Map<string, number>()
  constructor(public options: Options) {}
  configure(config: MatchConfig) {
    this.types = config.robots.map((bot) => new Map(bot.parts.map((p) => [p.id, p.type])))
  }
  unlock = () => {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const c = (this.ctx = new AudioContext())
    const master = c.createDynamicsCompressor()
    master.threshold.value = -14
    master.knee.value = 9
    master.ratio.value = 12
    master.attack.value = 0.003
    master.release.value = 0.16
    // Bound even simultaneous transients during the compressor attack.
    const ceiling = c.createWaveShaper()
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.9 * Math.tanh(((i - 1024) / 1024) * 1.35))
    master.connect(ceiling).connect(c.destination)
    this.buses = { ui: c.createGain(), effects: c.createGain(), music: c.createGain() }
    this.duck = c.createGain()
    this.buses.music.connect(this.duck).connect(master)
    this.buses.ui.connect(master)
    this.buses.effects.connect(master)
    for (const bus of ['ui', 'effects', 'music'] as const)
      this.buses[bus].gain.value = this.muted ? 0 : this.options[bus]
    for (const name of [...samples, 'ambient', 'combat']) {
      const ext = name === 'ambient' || name === 'combat' ? 'mp3' : 'wav'
      const loaded = fetch('./audio/' + name + '.' + ext)
        .then((r) => {
          if (!r.ok) throw Error(r.statusText)
          return r.arrayBuffer()
        })
        .then((data) => c.decodeAudioData(data))
        .then((buffer) => {
          this.buffers.set(name, buffer)
        })
        .catch((err) => console.warn('Audio unavailable', name, err))
      this.pending.set(name, loaded)
    }
  }
  private connect<S extends Voice['source']>(source: S, bus: Channel, volume: number, pan?: number) {
    const c = this.ctx!,
      gain = c.createGain()
    gain.gain.value = volume
    source.connect(gain)
    const p = pan === undefined ? undefined : c.createStereoPanner()
    if (p) {
      p.pan.value = Math.max(-1, Math.min(1, pan!))
      gain.connect(p)
    }
    const output = p ?? gain
    output.connect(this.buses[bus])
    const voice = { source, gain, pan: p, ending: false }
    this.voices.add(voice)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      p?.disconnect()
      this.voices.delete(voice)
    }
    return voice
  }
  private stop(v: Voice, fade = 0.018) {
    if (v.ending) return
    v.ending = true
    const t = this.ctx!.currentTime
    v.gain.gain.cancelAndHoldAtTime(t)
    v.gain.gain.linearRampToValueAtTime(0, t + fade)
    v.source.stop(t + fade)
  }
  reset() {
    this.generation++
    this.warn = false
    this.scrapeUntil = 0
    this.loops.clear()
    for (const v of this.voices) this.stop(v, v === this.track ? 0.4 : 0.018)
    this.track = undefined
    if (this.ctx) {
      const t = this.ctx.currentTime
      this.duck.gain.cancelScheduledValues(t)
      this.duck.gain.setTargetAtTime(1, t, 0.04)
    }
  }
  private play(name: string, volume: number, bus: Channel, pan?: number, rate = 1, delay = 0, loop = false) {
    const buffer = this.buffers.get(name),
      c = this.ctx
    if (!c || !buffer || this.voices.size >= limit) return
    const source = c.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    source.playbackRate.value = rate
    const voice = this.connect(source, bus, volume, pan)
    source.start(c.currentTime + delay)
    return voice
  }
  cue = (kind: string) => {
    if (!this.ctx || this.muted || !this.options.ui || !cues.includes(kind)) return
    const generation = this.generation
    void this.pending.get(kind)?.then(() => {
      if (this.generation === generation) this.play(kind, kind === 'click' ? 0.28 : 0.49, 'ui')
    })
  }
  private loop(name: string, volume: number, rate = 1, pan?: number) {
    let v = this.loops.get(name)
    if (volume <= 0) {
      if (v) this.stop(v, 0.065)
      this.loops.delete(name)
      return
    }
    if (!v) {
      v = this.play(name, 0, 'effects', pan, rate, 0, true)
      if (!v) return
      this.loops.set(name, v)
    }
    const t = this.ctx!.currentTime
    v.gain.gain.setTargetAtTime(volume, t, 0.045)
    v.source.playbackRate.setTargetAtTime(rate, t, 0.065)
    if (v.pan) v.pan.pan.setTargetAtTime(pan ?? 0, t, 0.04)
  }
  private drive(me: RobotRuntime, index: number, speed: number) {
    let motor = 0,
      rotor = 0,
      load = 0,
      spinLoad = 0
    for (const part of me.parts) {
      if (part.detached) continue
      const type = this.types[index]?.get(part.id) ?? ''
      if (wheels.has(type)) {
        motor = Math.max(motor, Math.abs(part.rpm))
        load += part.load
      } else if (rotors.has(type) || thrusters.has(type)) {
        rotor = Math.max(rotor, Math.abs(part.rpm))
        spinLoad = Math.max(spinLoad, part.load, part.thrust / 500, part.active ? 0.6 : 0)
      }
    }
    const m = clamp(motor / 360),
      r = clamp(rotor / 560)
    const motorGain = 0.064 + 0.095 * clamp(me.power / 4200) + 0.05 * clamp(load / (me.mass * 10)) * m
    const rotorGain = clamp(rotor / 60) * (0.14 + 0.17 * clamp(spinLoad))
    this.loop('motorLow', motorGain * (1 - m), speed * (0.83 + m))
    this.loop('motorHigh', motorGain * m, speed * (0.62 + m * 0.76))
    this.loop('rotorLow', rotorGain * (1 - r), speed * (0.64 + r * 1.24))
    this.loop('rotorHigh', rotorGain * r, speed * (0.54 + r * 0.89))
    this.loop('steam', 0.31 * clamp((me.temp - 72) / 38))
    this.loop('alarm', 0.14 * clamp((me.temp - 85) / 16), 1 + 0.19 * clamp((me.temp - 85) / 30))
  }
  private impact(e: ImpactEvent, me: RobotRuntime, gain: number, pan: number) {
    const c = this.ctx!,
      t = c.currentTime
    const level = tier(e)
    const last = this.lastVariant.get(level)
    const variant = last
      ? 1 + ((last + Math.floor(Math.random() * 2)) % 3)
      : 1 + Math.floor(Math.random() * 3)
    this.lastVariant.set(level, variant)
    this.play(level + variant, gain, 'effects', pan, 0.95 + 0.1 * Math.random())
    if (level !== 'heavy') return
    this.duck.gain.cancelAndHoldAtTime(t)
    this.duck.gain.linearRampToValueAtTime(0.32, t + 0.014)
    this.duck.gain.setTargetAtTime(1, t + 0.1, 0.135)
    if (this.voices.size >= limit) return
    // Preserve the original mass-dependent sub sweep.
    const wave = c.createOscillator(),
      duration = 0.16 + 0.28 * strength(e)
    wave.frequency.setValueAtTime(me.mass < 100 ? 160 : 110, t)
    wave.frequency.exponentialRampToValueAtTime(31, t + duration)
    const { gain: vol } = this.connect(wave, 'effects', 0, pan)
    vol.gain.setValueAtTime(0, t)
    vol.gain.linearRampToValueAtTime(0.68 * gain, t + 0.006)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    wave.start(t)
    wave.stop(t + duration + 0.02)
  }
  update(f: ReplayFrame | null, index = 0, speed = 1) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    for (const bus of ['music', 'ui', 'effects'] as const)
      this.buses[bus].gain.setTargetAtTime(this.muted ? 0 : this.options[bus], t, 0.02)
    const name = f ? 'combat' : 'ambient'
    if (this.track && this.track.source.buffer !== this.buffers.get(name)) {
      this.stop(this.track, 0.4)
      this.track = undefined
    }
    if (!this.track) {
      this.track = this.play(name, 0, 'music', undefined, 1, 0, true)
      if (this.track) this.track.gain.gain.linearRampToValueAtTime(f ? 0.52 : 0.95, t + 0.4)
    }
    const me = f?.robots[index]
    if (!f || !me || me.out) {
      for (const v of this.loops.values()) this.stop(v)
      this.loops.clear()
      this.scrapeUntil = 0
      return
    }
    this.drive(me, index, speed)
    const warning = f.hazards.some((h) => h.warn)
    if (warning && !this.warn) this.play('alarm', 0.12, 'effects')
    this.warn = warning
    let friction = 0
    const events = f.events.length > 1 ? [...f.events].sort((a, b) => b.impulse - a.impulse) : f.events
    for (const e of events) {
      if (e.kind === 'heat') continue
      const dx = e.p[0] - me.p[0],
        range = Math.hypot(dx, e.p[1] - me.p[1], e.p[2] - me.p[2])
      const pan = dx / (2 + range),
        distance = 1 / (1 + 0.16 * range)
      if (e.kind === 'wear' || e.kind === 'crush') {
        const amount = clamp(slip(e, f.robots) / 12) * distance
        if (amount > friction) {
          friction = amount
          this.loop('scrape', 0.42 * amount, 0.85 + 0.4 * amount, pan)
          this.scrapeUntil = t + 0.16 / Math.max(0.25, speed)
        }
      }
      if (this.voices.size >= limit - 3) continue
      if (e.kind === 'detach') this.play('debris', 0.63 * distance, 'effects', pan, 1, 0.035)
      else if (e.kind !== 'wear' && e.impulse > 0)
        this.impact(e, me, (0.21 + 0.71 * strength(e)) * distance, pan)
    }
    if (t >= this.scrapeUntil && this.loops.has('scrape')) {
      this.stop(this.loops.get('scrape')!, 0.08)
      this.loops.delete('scrape')
    }
  }
}
