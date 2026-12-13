import { analyzeStrike, type Analysis } from './ui/review'
import {
  accentSeconds,
  impactRate,
  classifyImpact,
  EventWindow,
  consequence,
  type Notice,
} from './impactPresentation'
import { Simulation } from './sim'
import { Experiment } from './sim/challenges'
import { Stage } from './render'
import { Controller, type Options, type Action } from './input'
import { Soundtrack } from './audio'
import { Recorder, seek, type Recording, type Cue, timeline, collectCues } from './replay'
import { idle, type MatchConfig, type ReplayFrame, type ImpactEvent } from './shared'
import type { Link } from './network'
export class Game {
  stage: Stage
  input: Controller
  sound: Soundtrack
  sim?: Simulation
  config!: MatchConfig
  network?: Link
  player = 0
  focus = 0
  prev?: ReplayFrame
  frame!: ReplayFrame
  camera: 'follow' | 'free' | 'tactical' = 'follow'
  vision = false
  xray = false
  photo = false
  paused = false
  rate = 1
  tick = 0
  slow = 0
  delay = 0
  lag = 0
  last = 0
  lastUpdate = 0
  lastSent = 0
  lastSnapshot = 0
  recording!: Recorder
  clip?: Recording
  cues: Cue[] = []
  highlight?: Analysis
  private autoRate = false
  setRate(rate: number) {
    this.autoRate = false
    this.rate = rate
  }
  experiment?: Experiment
  mode: 'off' | 'garage' | 'play' | 'replay' | 'finish' = 'off'
  onUpdate = () => {}
  onFinish: (r: Recording) => void = () => {}
  onError: (e: unknown) => void = console.error
  perfs: number[] = []
  physics: number[] = []
  diagnostics = false
  latestHit?: ImpactEvent
  notice?: Notice
  private delivered = new EventWindow()
  private slowUntil = 0
  scrub(tick: number) {
    if (this.mode !== 'replay' || !this.clip) return
    this.tick = Math.max(this.clip.frames[0].tick, Math.min(tick, this.clip.frames.at(-1)!.tick))
    this.frame = seek(this.clip, this.tick).frame
    this.prev = undefined
    this.latestHit = this.notice = undefined
    this.events = []
    this.delivered.reset()
    this.stage.resetImpacts()
    this.pause(true)
  }
  private snapshots: ReplayFrame[] = []
  private events: ImpactEvent[] = []
  constructor(
    readonly canvas: HTMLCanvasElement,
    public options: Options,
  ) {
    this.stage = new Stage(canvas)
    this.sound = new Soundtrack(options)
    this.sound.muted = !!options.muted
    this.input = new Controller(canvas, options)
    this.input.onAction = this.act
    window.addEventListener('pointerdown', this.sound.unlock, true)
    window.addEventListener('keydown', this.sound.unlock, true)
    document.addEventListener('click', (e) => {
      if ((e.target as Element)?.closest('button')) this.sound.cue('click')
    })
    document.addEventListener('visibilitychange', () => {
      this.last = 0
      if (document.hidden) {
        this.input.reset()
        void this.sound.ctx?.suspend()
        if (this.mode === 'play' && !this.network) this.pause(true)
      } else if (this.sound.ctx) void this.sound.ctx.resume()
    })
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault()
        this.diagnostics = !this.diagnostics
      }
    })
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.pause(true)
      this.onError(new Error('WebGL'))
    })
    canvas.addEventListener('webglcontextrestored', () => location.reload())
    requestAnimationFrame(this.loop)
  }
  act = (a: Action) => {
    if (a === 'pause') this.pause(!this.paused)
    if (this.paused && this.mode === 'play') {
      if (a === 'step' && this.sim && ['lab', 'sandbox', 'challenge'].includes(this.config.mode)) this.step()
      return
    }
    if (a === 'camera')
      this.camera = this.camera === 'follow' ? 'tactical' : this.camera === 'tactical' ? 'free' : 'follow'
    if (a === 'photo' && !this.network) this.photo = !this.photo
    if (a === 'vision') this.vision = !this.vision
    if (a === 'xray') this.xray = !this.xray
    this.onUpdate()
  }
  pause(v: boolean) {
    this.paused = v
    this.input.reset()
    this.onUpdate()
  }
  stop() {
    this.stage.endDisplay()
    this.input.reset()
    this.input.enabled = false
    this.sim?.dispose()
    this.sim = undefined
    this.network?.close()
    this.network = undefined
    this.mode = 'off'
    this.vision = this.xray = this.photo = this.paused = false
    this.canvas.style.visibility = 'hidden'
    this.clip = undefined
    this.cues = []
    this.highlight = undefined
    this.autoRate = false
    this.events = []
    this.snapshots = []
    this.prev = undefined
    this.latestHit = this.notice = undefined
    this.slow = this.slowUntil = 0
    this.delivered.reset()
  }
  garage() {
    this.stop()
    this.canvas.style.visibility = ''
    this.mode = 'garage'
  }
  start(config: MatchConfig, player = 0, network?: Link, last?: Recording) {
    if (this.network === network && network && this.config?.id === config.id) return
    this.stop()
    this.config = config
    this.network = network
    this.player = this.focus = player
    this.input.enabled = true
    this.input.manual = false
    this.rate = 1
    this.mode = 'play'
    this.camera = 'follow'
    this.delay = network
      ? 1.6
      : config.mode === 'lab' || config.mode === 'challenge' || config.mode === 'sandbox'
        ? 0
        : 1.55
    this.recording = new Recorder(config, player)
    this.lastSnapshot = 0
    this.lastSent = 0
    this.lag = 0
    this.last = 0
    this.tick = 0
    this.slow = 0
    this.perfs = []
    this.physics = []
    if (config.challenge)
      this.experiment = new Experiment(config, this.experiment, last?.frames, last?.player)
    const world = new Simulation(config)
    this.frame = world.frame()
    this.recording.take(this.frame)
    if (network) {
      world.dispose()
      network.onFrame = (f) => {
        if (f.tick <= this.frame.tick && !f.done) return
        this.snapshots.push(f)
        if (this.snapshots.length > 6) this.snapshots.shift()
      }
    } else this.sim = world
    this.stage.vectors = { velocity: true, forces: true, impacts: true }
    this.stage.match(config)
    this.canvas.style.visibility = ''
    this.sound.cue(this.delay ? 'count' : 'start')
  }
  replay(record: Recording, kill = false) {
    this.stop()
    this.clip = record
    this.cues = timeline(record)
    this.config = record.config
    this.player = this.focus = record.player
    this.mode = 'replay'
    this.camera = 'follow'
    this.highlight = kill ? analyzeStrike(record) : undefined
    this.autoRate = !!this.highlight
    this.rate = this.highlight ? 0.25 : 1
    this.delay = 0
    this.tick = record.frames[0].tick
    if (this.highlight) {
      this.focus = this.highlight.event.robot
      this.tick = Math.max(this.tick, this.highlight.event.tick - 28)
    }
    this.frame = seek(record, this.tick).frame
    this.stage.match(record.config)
    this.canvas.style.visibility = ''
    this.input.enabled = true
  }
  private accept(frame: ReplayFrame) {
    this.prev = this.frame
    this.frame = frame
    this.tick = frame.tick
    this.recording.take(frame)
    this.events.push(...frame.events)
    if (this.frame.done) this.finish()
  }
  step() {
    if (!this.sim || this.mode !== 'play') return
    const command = this.input.sample()
    const a = performance.now()
    this.sim.step([command])
    const frame = this.sim.frame()
    this.physics.push(performance.now() - a)
    if (this.config.challenge && this.experiment) {
      this.experiment.update(frame, command)
      if (this.experiment.passed) {
        frame.done = true
        frame.winner = 0
      } else if (frame.done) frame.winner = -1
    }
    if (
      this.options.slow &&
      frame.tick >= this.slowUntil &&
      frame.events.some(
        (e) => e.robot === this.player && (e.kind === 'detach' || classifyImpact(e).band === 'heavy'),
      )
    ) {
      this.slow = accentSeconds
      this.slowUntil = frame.tick + 100
    }
    this.accept(frame)
  }
  surrender() {
    if (this.network) {
      this.network.send({ type: 'surrender' })
      this.pause(false)
      return
    }
    if (!this.sim) return
    this.sim.surrender(this.player)
    // No simulation step occurred. The previous step's events are already recorded.
    const frame = { ...this.sim.frame(), events: [] }
    if (!frame.done) {
      frame.done = true
      frame.winner = -1
    }
    this.accept(frame)
    this.pause(false)
  }
  finish() {
    if (this.mode !== 'play') return
    this.mode = 'finish'
    this.slow = 0
    this.focus = this.player
    this.vision = this.xray = false
    this.input.enabled = false
    this.input.reset()
    this.sim?.dispose()
    this.sim = undefined
    this.network?.close()
    this.network = undefined
    this.photo = this.paused = false
    this.sound.cue(this.frame.winner === this.player ? 'win' : 'loss')
    this.onFinish(this.recording.record)
  }
  private loop = (now: number) => {
    try {
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0
      if (this.mode === 'play' && !this.paused && this.delay === 0 && this.last)
        this.perfs.push(now - this.last)
      if (this.perfs.length > 900) this.perfs.splice(0, 180)
      if (this.physics.length > 1200) this.physics.splice(0, 180)
      this.last = now
      let alpha = 1,
        pose: ReplayFrame | undefined
      if (this.mode === 'play') {
        if (this.delay > 0 && (!this.paused || this.network)) {
          const old = Math.ceil(this.delay)
          this.delay = Math.max(0, this.delay - dt)
          if (old !== Math.ceil(this.delay)) this.sound.cue(this.delay ? 'count' : 'start')
        }
        if (this.network) {
          if (now - this.lastSent >= 25) {
            this.network.input(this.paused ? idle() : this.input.sample())
            this.lastSent = now
          }
          if (
            this.snapshots.length &&
            (!this.lastSnapshot || now - this.lastSnapshot >= 48 || this.snapshots.length > 2)
          ) {
            this.accept(this.snapshots.shift()!)
            this.lastSnapshot = now
            this.delay = 0
          }
          alpha = Math.min(1, (now - this.lastSnapshot) / 50)
        } else if (!this.paused && !this.delay) {
          this.lag += dt * impactRate(this.slow)
          this.slow = Math.max(0, this.slow - dt)
          while (this.lag >= 1 / 60 && this.sim) {
            this.lag -= 1 / 60
            this.step()
          }
          alpha = this.lag * 60
        } else this.input.sample()
      } else if (this.mode === 'replay' && this.clip) {
        this.input.sample()
        const end = this.clip.frames.at(-1)!.tick
        if (this.autoRate && this.highlight)
          this.rate = Math.abs(this.tick - this.highlight.event.tick) <= 40 ? 0.25 : 1
        const from = this.tick
        const advancing = !this.paused
        if (advancing) this.tick = Math.min(end, this.tick + 60 * dt * this.rate)
        if (this.tick >= end) this.paused = true
        const s = seek(this.clip, this.tick)
        if (s.frame.tick < this.frame.tick) this.latestHit = undefined
        if (advancing) collectCues(this.cues, from, this.tick, this.events)
        this.frame = s.frame
        this.prev = s.prev
        alpha = s.alpha
        pose = s.pose
      }
      const scene = this.mode !== 'off' && this.mode !== 'garage'
      this.events = this.delivered.take(this.events, this.tick)
      if (this.events.length && scene)
        this.notice = consequence(
          this.events,
          this.frame,
          this.config.robots[this.focus],
          this.focus,
          this.notice,
        )
      const rendered = scene ? { ...(pose ?? this.frame), events: this.events } : null
      if (this.events.length) {
        for (const e of this.events) {
          if (e.robot !== this.focus || !classifyImpact(e).band) continue
          if (
            !this.latestHit ||
            this.latestHit.robot !== this.focus ||
            this.tick - this.latestHit.tick > 34 ||
            e.impulse > this.latestHit.impulse
          )
            this.latestHit = e
        }
      }
      if (this.mode === 'off' && this.stage.showing && !document.hidden) {
        this.stage.draw(null, { quality: this.options.quality })
      } else if (this.mode !== 'off')
        this.stage.draw(
          this.network && rendered
            ? this.network.prediction.project(rendered, this.player, now - this.lastSnapshot)
            : rendered,
          {
            strike:
              this.mode === 'replay' &&
              this.highlight &&
              this.highlight.event.robot === this.focus &&
              !this.vision &&
              !this.xray &&
              Math.abs(this.tick - this.highlight.event.tick) <= 42
                ? (this.highlight.contact ?? this.highlight.event)
                : undefined,
            intro: this.mode === 'play' ? this.delay / (this.network ? 1.6 : 1.55) : 0,
            finish: this.mode === 'finish',
            quality: this.options.quality,
            shake: this.options.shake,
            flashes: this.options.flashes,
            vision: this.vision,
            xray: this.xray,
            camera: this.camera,
            player: this.focus,
            prev: this.prev,
            paused: this.paused && !this.network,
            alpha,
          },
        )
      this.sound.update(
        // The last physical step (or the last replay interval) can still carry an impact.
        scene && ((!this.paused && this.mode !== 'finish') || this.events.length > 0) ? rendered : null,
        this.focus,
        this.slow > 0 ? impactRate(this.slow) : this.rate,
        this.stage.listenerAxes,
      )
      this.events = []
      if (scene && now - this.lastUpdate >= 80) {
        this.lastUpdate = now
        this.onUpdate()
      }
      requestAnimationFrame(this.loop)
    } catch (e) {
      this.stop()
      this.onError(e)
    }
  }
}
