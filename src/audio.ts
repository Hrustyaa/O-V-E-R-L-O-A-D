import type { Options } from './input'
import type { ImpactEvent, MatchConfig, ReplayFrame, RobotRuntime, V } from './shared'
import { classifyImpact, presentationEvents, impactThresholds, type ImpactBand } from './impactPresentation'
import { motors, wheels } from './sim/shapes'
import { parts } from './content'
import musicLoops from './audio-loops.json'

// Bands come from A's shared adapter (A1/A3). The mixer owns only levels per band, not thresholds.
const level: Record<ImpactBand, number> = { light: 0.16, medium: 0.47, heavy: 0.88 }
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
  'crush',
  'debris',
  'landing',
  ...['light', 'medium', 'heavy'].flatMap((level) => [1, 2, 3].map((i) => level + i)),
]
const clamp = (x: number) => Math.max(0, Math.min(1, x))
type Channel = 'music' | 'effects' | 'ui'
type Voice = {
  source: AudioBufferSourceNode
  gain: GainNode
  pan?: StereoPannerNode
  bus: Channel
  ending: boolean
}
type Loop = Voice & { volume?: number; rate?: number; position?: number; quietAt?: number }
// MP3 frames on opposite sides of a cut can decode slightly differently.
// Crossfade 30 ms of the duplicate handle into the head, once per decode.
function joinMusic(buffer: AudioBuffer, duration: number) {
  const start = Math.round(musicLoops.padding * buffer.sampleRate)
  const end = start + Math.round(duration * buffer.sampleRate)
  const length = Math.min(Math.round(0.03 * buffer.sampleRate), buffer.length - end)
  if (length < 2) return
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const pcm = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      const t = i / (length - 1)
      pcm[start + i] = (1 - t) * pcm[end + i] + t * pcm[start + i]
    }
  }
}
const limit = 22
// cancelAndHoldAtTime is optional in some engines. Preserve the current value before fading.
function hold(param: AudioParam, at: number) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(at)
  else {
    const value = param.value
    param.cancelScheduledValues(at)
    param.setValueAtTime(value, at)
  }
}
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
  private mix: Partial<Record<Channel, number>> = {}
  private lastBreak: number[] = []
  private nextWarning = 0
  private lastAccent = -Infinity
  private lastLanding = -Infinity
  private wasLive = false
  private track?: Loop
  private warn = false
  private scrapeUntil = 0
  private crushUntil = 0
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
    this.lastBreak = []
    this.nextWarning = 0
    this.lastAccent = this.lastLanding = -Infinity
    this.wasLive = false
  }
  // Effects only: UI cues (count/start/win/loss) are queued by Game and must survive.
  private silence(fade = 0.03) {
    this.warn = false
    this.scrapeUntil = 0
    this.crushUntil = 0
    this.loops.clear()
    if (!this.ctx) return
    for (const v of this.voices) if (v.bus === 'effects') this.stop(v, fade)
    const t = this.ctx.currentTime
    hold(this.duck.gain, t)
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
    master.threshold.value = -10
    master.knee.value = 9
    master.ratio.value = 5
    master.attack.value = 0.003
    master.release.value = 0.16
    // Bound even simultaneous transients during the compressor attack.
    const ceiling = c.createWaveShaper()
    // Unity gain through normal playback. Only round off exceptional transients.
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i - 1024) / 1024
      const over = Math.abs(x) - 0.54
      return over <= 0 ? x : Math.sign(x) * (0.54 + 0.32 * Math.tanh(over / 0.32))
    })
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
          if (name === 'ambient' || name === 'combat') joinMusic(buffer, musicLoops[name])
          this.buffers.set(name, buffer)
        })
        .catch((err) => console.warn('Audio unavailable', name, err))
      this.pending.set(name, loaded)
    }
  }
  private connect(source: AudioBufferSourceNode, bus: Channel, volume: number, pan?: number) {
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
    hold(v.gain.gain, t)
    v.gain.gain.linearRampToValueAtTime(0, t + fade)
    v.source.stop(t + fade)
  }
  private play(name: string, volume: number, bus: Channel, pan?: number, rate = 1, delay = 0, loop = false) {
    const buffer = this.buffers.get(name),
      c = this.ctx
    if (!c || !buffer || this.voices.size >= limit) return
    if (!loop) {
      // A burst of contacts can span several render frames. Bound overlapping
      // tails even when each event has a distinct simulation ID.
      let copies = 0
      for (const v of this.voices) {
        if (v.source.buffer === buffer && !v.ending && ++copies >= 2) return
      }
    }
    const source = c.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    source.playbackRate.value = rate
    const voice = this.connect(source, bus, volume, pan)
    if (name === 'ambient' || name === 'combat') {
      source.loopStart = musicLoops.padding
      source.loopEnd = musicLoops.padding + musicLoops[name]
      source.start(c.currentTime + delay, source.loopStart)
    } else source.start(c.currentTime + delay)
    return voice
  }
  cue = (kind: string) => {
    if (!this.ctx || this.muted || !this.options.ui || !cues.includes(kind)) return
    const context = this.ctx,
      queued = context.currentTime
    void this.pending.get(kind)?.then(() => {
      if (!this.muted && context.currentTime - queued < 0.5)
        this.play(kind, kind === 'click' ? 0.24 : 0.38, 'ui')
    })
  }
  private loop(name: string, volume: number, rate = 1, pan?: number, coast = false) {
    let v = this.loops.get(name)
    const t = this.ctx!.currentTime
    // A jammed rotor can cross the audible RPM threshold on successive ticks.
    // Fade to silence but keep phase through brief stalls. A lost part stops immediately.
    if (v && volume <= 0 && coast) {
      v.quietAt ??= t
      if (t - v.quietAt < 0.16) {
        if (v.volume !== 0) v.gain.gain.setTargetAtTime(0, t, 0.022)
        v.volume = 0
        return
      }
    }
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
    v.quietAt = undefined
    if (!v.volume || Math.abs(v.volume - volume) > 0.002) {
      v.gain.gain.setTargetAtTime(volume, t, 0.045)
      v.volume = volume
    }
    if (v.rate === undefined || Math.abs(v.rate - rate) > 0.006) {
      v.source.playbackRate.setTargetAtTime(rate, t, 0.065)
      v.rate = rate
    }
    if (v.pan && pan !== undefined && (v.position === undefined || Math.abs(v.position - pan) > 0.01)) {
      v.pan.pan.setTargetAtTime(pan, t, 0.04)
      v.position = pan
    }
  }
  private drive(me: RobotRuntime, index: number, speed: number) {
    let motor = 0,
      rotor = 0,
      load = 0,
      driven = false,
      hasRotor = false,
      spinLoad = 0
    for (const part of me.parts) {
      if (part.detached || part.function <= 0) continue
      const type = this.types[index]?.get(part.id) ?? ''
      if (motors.has(type)) driven ||= part.active
      if (wheels.has(type)) {
        motor = Math.max(motor, Math.abs(part.rpm))
        load += part.load
      } else if (parts[type]?.cat === 'rotor') {
        // Weapon rotors only (A0 §2): turrets and thrusters are not a combat spinner.
        hasRotor = true
        rotor = Math.max(rotor, Math.abs(part.rpm))
        if (part.active) spinLoad = 1
      }
    }
    const m = clamp(motor / 360),
      r = clamp(rotor / 560)
    // Follow actual RPM through spin-down. Battery or motor loss mutes powered drive noise.
    const motorGain = driven
      ? 0.095 + 0.07 * clamp(me.power / 8500) + 0.045 * clamp(load / Math.max(1, me.mass * 10)) * m
      : 0
    const rotorGain = clamp((rotor - 6) / 60) * (0.073 + 0.091 * spinLoad)
    const pitch = Math.max(0.68, Math.min(1.15, Math.sqrt(speed)))
    this.loop('motorLow', motorGain * (1 - 0.86 * m), pitch * (0.87 + 0.51 * m))
    this.loop('motorHigh', motorGain * (0.06 + 0.94 * m), pitch * (0.78 + m * 0.51))
    this.loop('rotorLow', rotorGain * (1 - 0.87 * r), pitch * (0.71 + r * 0.67), undefined, hasRotor)
    this.loop('rotorHigh', rotorGain * r, pitch * (0.73 + r * 0.39), undefined, hasRotor)
    this.loop('steam', 0.17 * clamp((me.temp - 72) / 38))
    this.loop('alarm', 0.24 * clamp((me.temp - 85) / 16), 1 + 0.1 * clamp((me.temp - 85) / 30))
  }
  private duckMusic(gain: number) {
    // Distant contacts and muted effects must not pump the backing track.
    const depth = 0.38 * clamp(this.options.effects * gain)
    if (this.muted || depth < 0.01) return
    const t = this.ctx!.currentTime
    hold(this.duck.gain, t)
    this.duck.gain.linearRampToValueAtTime(1 - depth, t + 0.04)
    this.duck.gain.setTargetAtTime(1, t + 0.14, 0.22)
  }
  // One crack per fracture cluster, including a simultaneous core failure.
  private critical(index: number, tick: number, gain: number, pan: number) {
    if (tick - (this.lastBreak[index] ?? -Infinity) < 4) return
    this.lastBreak[index] = tick
    const volume = 0.56 * gain
    if (this.play('debris', volume, 'effects', pan, 0.97, 0.015)) this.duckMusic(volume)
  }
  private impact(e: ImpactEvent, band: ImpactBand, mass: number, gain: number, pan: number) {
    const last = this.lastVariant.get(band)
    const variant = last
      ? 1 + ((last + Math.floor(Math.random() * 2)) % 3)
      : 1 + Math.floor(Math.random() * 3)
    this.lastVariant.set(band, variant)
    const rate = 1.052 - 0.105 * clamp((mass - 50) / 130) + 0.044 * (Math.random() - 0.5)
    const strength = band === 'heavy' ? 0.84 + 0.16 * clamp((e.impulse / impactThresholds.heavy - 1) / 2) : 1
    const volume = gain * strength
    if (this.play(band + variant, volume, 'effects', pan, rate) && band === 'heavy') this.duckMusic(volume)
  }
  update(f: ReplayFrame | null, index = 0, speed = 1, axes?: ArrayLike<number>) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    for (const bus of ['music', 'ui', 'effects'] as const) {
      const value = this.muted ? 0 : this.options[bus]
      if (this.mix[bus] === value) continue
      this.buses[bus].gain.setTargetAtTime(value, t, 0.02)
      this.mix[bus] = value
    }
    const name = f && !f.done ? 'combat' : 'ambient'
    const fade = name === 'combat' ? 0.86 : 0.48
    if (this.track && this.buffers.has(name) && this.track.source.buffer !== this.buffers.get(name)) {
      this.stop(this.track, fade)
      this.track = undefined
    }
    if (!this.track) {
      this.track = this.play(name, 0, 'music', undefined, 1, 0, true)
      if (this.track) {
        const level = 0.7 * (name === 'combat' ? 0.68 : 0.93)
        this.track.gain.gain.linearRampToValueAtTime(level, t + fade)
      }
    }
    // Pause, off, garage, finish, end of replay: combat loops go, history stays.
    const me = f?.robots[index]
    if (!f || !me) {
      if (this.wasLive) this.silence()
      this.wasLive = false
      return
    }
    // Listener stays on the focused machine. First matrixWorld column is camera-right.
    const rightX = axes?.[0] ?? 1,
      rightY = axes?.[1] ?? 0,
      rightZ = axes?.[2] ?? 0
    const panAt = (p: V, range: number) =>
      ((p[0] - me.p[0]) * rightX + (p[1] - me.p[1]) * rightY + (p[2] - me.p[2]) * rightZ) / (2 + range)

    let batch = f.events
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
      if (!first && was === '' && bot.out === 'core') {
        const dx = bot.p[0] - me.p[0],
          range = Math.hypot(dx, bot.p[1] - me.p[1], bot.p[2] - me.p[2])
        this.critical(i, f.tick, 1 / (1 + 0.16 * range), panAt(bot.p, range))
      }
    }
    if (this.heard.size > 512)
      for (const [k, tick] of this.heard) if (f.tick - tick > history) this.heard.delete(k)
    this.wasLive = !f.done
    const mobile = !me.out && !f.done
    if (mobile) {
      this.drive(me, index, speed)
      const warning = f.hazards.some((h) => h.warn)
      if (warning && !this.warn && t >= this.nextWarning && !this.loops.has('alarm')) {
        this.play('alarm', 0.21, 'effects')
        this.nextWarning = t + 2
      }
      this.warn = warning
    } else if (this.loops.size) {
      for (const v of this.loops.values()) this.stop(v)
      this.loops.clear()
      this.scrapeUntil = 0
      this.crushUntil = 0
    }
    let friction = 0,
      scrapePan = 0,
      compression = 0,
      crushPan = 0,
      accents = 0
    if (!batch.length && !this.loops.has('scrape') && !this.loops.has('crush')) return
    // Sort a copy. A replay frame can carry several ticks of real events.
    const events = presentationEvents(batch).filter(
      (e) => e.kind !== 'heat' && e.tick <= f.tick && f.tick - e.tick <= stale && this.fresh(e),
    )
    if (events.length > 1) events.sort((a, b) => b.impulse - a.impulse)
    for (const e of events) {
      const dx = e.p[0] - me.p[0],
        range = Math.hypot(dx, e.p[1] - me.p[1], e.p[2] - me.p[2])
      const pan = panAt(e.p, range),
        distance = 1 / (1 + 0.16 * range)
      if (mobile && (e.kind === 'wear' || e.kind === 'crush')) {
        const amount = clamp(slip(e, f.robots) / 12) * distance
        if (amount > friction) {
          friction = amount
          scrapePan = pan
        }
        // Normal compression can damage a shell with no tangential motion.
        // Follow only the strongest measured HP loss, never stack attacks.
        if (e.kind === 'crush' && e.damage > 0) {
          const pressure = Math.sqrt(clamp(e.damage * 80)) * distance
          if (pressure > compression) {
            compression = pressure
            crushPan = pan
          }
        }
        continue
      }
      if (this.voices.size >= limit - 3) continue
      if (e.kind === 'landing') {
        if (f.tick - this.lastLanding >= 3) {
          const type = this.types[e.robot]?.get(e.part)
          const rubber = type && parts[type]?.material === 'rubber'
          const gain = (0.12 + 0.25 * clamp(e.impulse / 40)) * distance
          this.play('landing', rubber ? gain * 0.35 : gain, 'effects', pan, rubber ? 0.8 : 1)
          this.lastLanding = f.tick
        }
        continue
      }
      const { band, critical } = classifyImpact(e)
      if (critical) this.critical(e.robot, f.tick, distance, pan)
      else if (band && accents < 2) {
        // Keep distinct hits at different points. Only the strongest leads the transient.
        const leading = f.tick - this.lastAccent >= 3
        this.impact(
          e,
          band,
          f.robots[e.robot]?.mass ?? me.mass,
          level[band] * distance * (leading ? 1 : 0.29),
          pan,
        )
        this.lastAccent = f.tick
        accents++
      }
    }
    if (friction > 0) {
      this.loop('scrape', 0.24 * friction, 0.84 + 0.2 * friction, scrapePan)
      this.scrapeUntil = t + 0.16 / Math.max(0.25, speed)
    }
    if (t >= this.scrapeUntil && this.loops.has('scrape')) {
      this.stop(this.loops.get('scrape')!, 0.08)
      this.loops.delete('scrape')
    }
    if (compression > 0) {
      this.loop('crush', 0.22 * compression, 0.94, crushPan)
      this.crushUntil = t + 0.16 / Math.max(0.25, speed)
    }
    if (t >= this.crushUntil && this.loops.has('crush')) {
      this.stop(this.loops.get('crush')!, 0.08)
      this.loops.delete('crush')
    }
  }
}
