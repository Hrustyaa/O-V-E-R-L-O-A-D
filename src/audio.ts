import type { Options } from './input'
import type { ReplayFrame } from './shared'
export class Soundtrack {
  muted = false
  ctx?: AudioContext
  engine?: OscillatorNode
  rotor?: OscillatorNode
  motor?: GainNode
  spin?: GainNode
  noise?: AudioBuffer
  next = 0
  beat = 0
  energy = 0
  voices = 0
  impactAt = 0
  warn = false
  hot = false
  constructor(public options: Options) {}
  unlock = () => {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const c = (this.ctx = new AudioContext())
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    for (const kind of ['engine', 'rotor'] as const) {
      const wave = (this[kind] = c.createOscillator()),
        vol = (this[kind === 'engine' ? 'motor' : 'spin'] = c.createGain())
      wave.type = kind === 'engine' ? 'sawtooth' : 'triangle'
      const eq = c.createBiquadFilter()
      eq.frequency.value = kind === 'engine' ? 190 : 840
      vol.gain.value = 0
      wave.connect(eq).connect(vol).connect(c.destination)
      wave.start()
    }
  }
  voice(
    hz: number,
    end: number,
    volume: number,
    seconds: number,
    type: OscillatorType | 'noise' = 'sine',
    pan = 0,
    delay = 0,
  ) {
    const c = this.ctx
    if (this.muted || !c || c.state !== 'running' || this.voices >= 28 || !volume) return
    const t = c.currentTime + delay
    const wave = type === 'noise' ? c.createBufferSource() : c.createOscillator()
    const gain = c.createGain(),
      p = c.createStereoPanner()
    p.pan.value = Math.min(1, Math.max(-1, pan))
    if (wave instanceof OscillatorNode) {
      wave.type = type as OscillatorType
      wave.frequency.setValueAtTime(hz, t)
      wave.frequency.exponentialRampToValueAtTime(end, t + seconds)
      wave.connect(gain)
    } else {
      wave.buffer = this.noise!
      const eq = c.createBiquadFilter()
      eq.type = 'bandpass'
      eq.frequency.setValueAtTime(hz, t)
      eq.frequency.exponentialRampToValueAtTime(end, t + seconds)
      wave.connect(eq).connect(gain)
    }
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    gain.connect(p).connect(c.destination)
    this.voices++
    wave.onended = () => {
      this.voices--
      wave.disconnect()
      gain.disconnect()
      p.disconnect()
    }
    wave.start(t)
    wave.stop(t + seconds + 0.02)
  }
  cue = (kind: string) => {
    const v = this.options.ui
    if (kind === 'click') {
      this.voice(1500, 360, 0.08 * v, 0.05, 'noise')
      this.voice(480, 270, 0.06 * v, 0.08)
      return
    }
    if (kind === 'open' || kind === 'start') this.voice(240, 45, 0.5 * v, 0.55)
    if (kind === 'count') {
      this.voice(520, 470, 0.12 * v, 0.17)
      return
    }
    const notes = kind === 'loss' ? [165, 130, 98] : kind === 'buy' ? [440, 660] : [220, 330, 440, 660]
    notes.forEach((hz, i) => this.voice(hz, hz * 1.002, 0.15 * v, 0.42, 'triangle', 0, 0.105 * i))
  }
  update(f: ReplayFrame | null, index = 0, speed = 1) {
    const c = this.ctx
    if (!c) return
    const me = f?.robots[index],
      t = c.currentTime,
      v = this.muted ? 0 : this.options.effects
    const velocity = me ? Math.hypot(...me.v) : 0,
      rpm = me ? Math.max(0, ...me.parts.map((p) => Math.abs(p.rpm))) : 0
    this.motor!.gain.setTargetAtTime(me && !me.out ? v * (0.034 + velocity * 0.004) : 0, t, 0.07)
    this.spin!.gain.setTargetAtTime(v * Math.min(0.07, rpm / 5400), t, 0.06)
    this.engine!.frequency.setTargetAtTime((47 + velocity * 5 + (me?.power || 0) / 480) * speed, t, 0.09)
    this.rotor!.frequency.setTargetAtTime((110 + rpm * 0.88) * speed, t, 0.09)
    if (me && f) {
      const warning = f.hazards.some((h) => h.warn)
      if ((warning && !this.warn) || (me.temp > 85 && !this.hot))
        this.voice(960, 720, 0.08 * v, 0.26, 'square')
      this.warn = warning
      this.hot = me.temp > 85
      const event = f.events.reduce<(typeof f.events)[number] | undefined>(
        (a, b) => (!a || a.impulse < b.impulse ? b : a),
        undefined,
      )
      if (event && t - this.impactAt > 0.047) {
        const range = Math.hypot(...me.p.map((x, i) => x - event.p[i])),
          pan = (event.p[0] - me.p[0]) / 6
        const intensity = Math.min(1, 0.08 + event.impulse / 380 + event.damage * 0.01),
          gain = (v * intensity) / (1 + 0.16 * range)
        this.impactAt = t
        this.energy = Math.max(this.energy, intensity)
        this.voice(110 + (me.mass < 100 ? 50 : 0), 31, gain * 0.68, 0.16 + 0.28 * intensity, 'sine', pan)
        this.voice(event.kind === 'wear' ? 3800 : 1800, 160, gain * 0.45, 0.35, 'noise', pan)
        this.voice(682 + intensity * 150, 350, 0.15 * gain, 0.18, 'triangle', pan)
        if (f.events.some((e) => e.kind === 'detach'))
          this.voice(4150, 570, gain * 0.53, 0.6, 'noise', pan, 0.06)
      }
    }
    if (t >= this.next) {
      const music = this.options.music
      const drive = me ? 0.38 + Math.min(0.62, velocity * 0.04 + this.energy) : 0
      const i = this.beat++,
        low = [55, 55, 65.406, 49][(i >> 4) % 4]
      if (i % 4 === 0) this.voice(low, low * 0.997, music * 0.094, 1.3, 'triangle')
      if (i % 8 === 0) this.voice(low * 3, low * 3.01, music * 0.028, 1.8)
      if (i % 4 === 0 || (drive > 0.7 && i % 8 === 3)) this.voice(142, 37, music * drive * 0.38, 0.23)
      if (i % 4 === 2) this.voice(7600, 2100, music * (drive + 0.18) * 0.071, 0.09, 'noise')
      if (me) {
        if (i % 8 === 4) this.voice(1450, 140, music * 0.09, 0.19, 'noise')
        const n = [2, 3, 4, 3, 2, 2, 4, 6][i % 8] * low
        this.voice(n, n, music * drive * 0.044, 0.22, 'triangle', i % 2 ? 0.33 : -0.33)
        if (me.parts.some((p) => p.thrust > 50)) this.voice(890, 500, v * 0.066, 0.26, 'noise')
        if (me.parts.some((p) => p.active && Math.abs(p.angle) > 0.05 && p.rpm === 0))
          this.voice(340, 120, v * 0.032, 0.17, 'triangle')
      }
      this.energy *= 0.76
      this.next = t + (me ? 0.128 : 0.218)
    }
  }
}
