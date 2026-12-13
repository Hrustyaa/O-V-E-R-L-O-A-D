import type { Options } from './input'
import type { ImpactEvent, MatchConfig, ReplayFrame, RobotRuntime, V } from './shared'
import { classifyImpact, presentationEvents, impactThresholds, type ImpactBand } from './impactPresentation'
import { wheels } from './sim/shapes'
import { parts } from './content'

// Bands come from A's shared adapter (A1/A3). The mixer owns only levels per band, not thresholds.
const level: Record<ImpactBand, number> = { light: 0.32, medium: 0.6, heavy: 0.92 }
function velocity(bot: RobotRuntime | undefined, p: V): V {
  if (!bot) return [0, 0, 0]
  const [a, b, c] = bot.w
  const x = p[0] - bot.com[0],
    y = p[1] - bot.com[1],
    z = p[2] - bot.com[2]
  return [bot.v[0] + b * z - c * y, bot.v[1] + c * x - a * z, bot.v[2] + a * y - b * x]
}
// Tangential sliding speed at the contact point (m/s), for the scrape loop only.
export function slip(e: ImpactEvent, robots: RobotRuntime[]) {
  const a = velocity(robots[e.robot], e.p),
    b = velocity(robots[e.attacker], e.p)
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2]
  const [i, j, k] = e.n
  return Math.hypot(y * k - z * j, z * i - x * k, x * j - y * i) / (Math.hypot(i, j, k) || 1)
}
export type Session = 'play' | 'net' | 'replay'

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
  bus: Channel
  ending: boolean
}
type Loop = Voice & { source: AudioBufferSourceNode }
const limit = 28
// Ticks. A keyframe batch in replay is ~6 ticks; older events or a bigger jump mean
// seek, reconnect or a stall, which must not be caught up audibly.
const stale = 30
const history = 600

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
  // Once-only key (A0 §3): session, config.id, pass, e.id. The pass is local state.
  private scope = 'play|?'
  private kind?: Session
  private pass = 0
  private heard = new Map<string, number>()
  private lastTick = -1
  private outs: string[] = []
  constructor(public options: Options) {}
  // Optional context from App (B). Without it events still dedupe, unknown parts stay silent.
  session(kind: Session | null, config?: MatchConfig) {
    this.silence()
    this.kind = kind ?? undefined
    this.scope = (kind ?? 'off') + '|' + (config?.id ?? '?')
    this.types = config ? config.robots.map((bot) => new Map(bot.parts.map((p) => [p.id, p.type]))) : []
    this.restart()
  }
  private restart() {
    this.pass++
    this.heard.clear()
    this.lastTick = -1
    this.outs = []
  }
  // Effects only: UI cues (count/start/win/loss) are queued by Game and must survive.
  private silence(fade = 0.03) {
    this.warn = false
    this.scrapeUntil = 0
    this.loops.clear()
    if (!this.ctx) return
    for (const v of this.voices) if (v.bus === 'effects') this.stop(v, fade)
    const t = this.ctx.currentTime
    this.duck.gain.cancelScheduledValues(t)
    this.duck.gain.setTargetAtTime(1, t, 0.04)
  }
  // Second guard behind Game's EventWindow and presentationEvents: one sound per id per pass.
  private fresh(e: ImpactEvent) {
    const base = this.scope + '|' + this.pass + '|'
    const keys = [base + e.id]
    // Two sides of one contact: same tick, point, J and opposite robots give one hit.
    if ((e.kind === 'impact' || e.kind === 'contact') && e.attacker >= 0)
      keys.push(
        base +
          [e.tick, Math.min(e.robot, e.attacker), Math.max(e.robot, e.attacker), ...e.p, e.impulse].join('/'),
      )
    if (keys.some((k) => this.heard.has(k))) return false
    for (const k of keys) this.heard.set(k, e.tick)
    return true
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
    const voice = { source, gain, pan: p, bus, ending: false }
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
      } else if (parts[type]?.cat === 'rotor' && part.function > 0 && part.active) {
        // Weapon rotors only (A0 §2): turrets and thrusters are not a combat spinner.
        rotor = Math.max(rotor, Math.abs(part.rpm))
        spinLoad = Math.max(spinLoad, part.load, 0.6)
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
  // Confirmed detach or a real failure (out '' -> 'core'). Possible at J = 0, no second hit.
  private critical(mass: number, gain: number, pan: number) {
    this.play('debris', 0.63 * gain, 'effects', pan, 1, 0.035)
    this.thump(mass, gain, pan, 0.38)
  }
  private thump(mass: number, gain: number, pan: number, duration: number) {
    const c = this.ctx!,
      t = c.currentTime
    this.duck.gain.cancelAndHoldAtTime(t)
    this.duck.gain.linearRampToValueAtTime(0.32, t + 0.014)
    this.duck.gain.setTargetAtTime(1, t + 0.1, 0.135)
    if (this.voices.size >= limit) return
    // Preserve the original mass-dependent sub sweep.
    const wave = c.createOscillator()
    wave.frequency.setValueAtTime(mass < 100 ? 160 : 110, t)
    wave.frequency.exponentialRampToValueAtTime(31, t + duration)
    const { gain: vol } = this.connect(wave, 'effects', 0, pan)
    vol.gain.setValueAtTime(0, t)
    vol.gain.linearRampToValueAtTime(0.68 * gain, t + 0.006)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    wave.start(t)
    wave.stop(t + duration + 0.02)
  }
  private impact(e: ImpactEvent, band: ImpactBand, me: RobotRuntime, gain: number, pan: number) {
    const last = this.lastVariant.get(band)
    const variant = last
      ? 1 + ((last + Math.floor(Math.random() * 2)) % 3)
      : 1 + Math.floor(Math.random() * 3)
    this.lastVariant.set(band, variant)
    this.play(band + variant, gain, 'effects', pan, 0.95 + 0.1 * Math.random())
    if (band === 'heavy')
      this.thump(me.mass, gain, pan, 0.16 + 0.28 * clamp((e.impulse / impactThresholds.heavy - 1) / 2))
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
    // Pause, off, garage, finish, end of replay: combat loops go, history stays.
    const me = f?.robots[index]
    let batch = f?.events ?? []
    if (f) {
      const back = this.lastTick >= 0 && f.tick < this.lastTick
      const leap = this.lastTick >= 0 && f.tick - this.lastTick > stale * Math.max(1, speed)
      if (back || (leap && this.kind === 'replay')) {
        // Restart or seek: new pass, cut tails, sync state without the skipped part.
        this.silence(0.02)
        this.restart()
        batch = []
      }
      const first = this.lastTick < 0
      this.lastTick = f.tick
      for (let i = 0; i < f.robots.length; i++) {
        const bot = f.robots[i],
          was = this.outs[i]
        this.outs[i] = bot.out
        if (!first && was === '' && bot.out === 'core' && me) {
          const dx = bot.p[0] - me.p[0],
            range = Math.hypot(dx, bot.p[1] - me.p[1], bot.p[2] - me.p[2])
          this.critical(bot.mass, 1 / (1 + 0.16 * range), dx / (2 + range))
        }
      }
      if (this.heard.size > 512)
        for (const [k, tick] of this.heard) if (f.tick - tick > history) this.heard.delete(k)
    }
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
    // Only the batch passed in; never sort the frame's own array in place.
    const events = presentationEvents(batch).filter(
      (e) => e.kind !== 'heat' && f.tick - e.tick <= stale && this.fresh(e),
    )
    if (events.length > 1) events.sort((a, b) => b.impulse - a.impulse)
    for (const e of events) {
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
      // Sustained crush/wear stay in the scrape loop, never a new attack per tick.
      const { band, critical } = classifyImpact(e)
      if (critical) this.critical(f.robots[e.robot]?.mass ?? me.mass, distance, pan)
      else if (band) this.impact(e, band, me, level[band] * distance, pan)
    }
    if (t >= this.scrapeUntil && this.loops.has('scrape')) {
      this.stop(this.loops.get('scrape')!, 0.08)
      this.loops.delete('scrape')
    }
  }
}
