import { parts } from '../catalog'
import { highlightPass } from './bloom'
import { GpuTiming } from './timing'
import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Dent, MatchConfig, ReplayFrame, RobotBlueprint, V } from '../shared'
import { analyze } from '../workshop/graph'
import { staticBalance, type VisionMode } from '../vision'
import type { ImpactEvent } from '../shared'
import { classifyImpact } from '../impactPresentation'
import { Effects } from './effects'
import { Materials } from './materials'
import { Foundry } from './foundry'
import { Rig, Vision, type GarageOptions } from './rig'
import { inspectionGain, surfaceDents, type Inspection } from './inspection'
import { H, PI } from './fabrication'
export type { GarageOptions } from './rig'

export interface DrawOptions {
  intro?: number
  strike?: ImpactEvent
  quality?: number
  shake?: number
  flashes?: boolean
  vision?: boolean
  xray?: boolean
  camera?: 'follow' | 'tactical' | 'free'
  player?: number
  paused?: boolean
  finish?: boolean
  prev?: ReplayFrame
  alpha?: number
}
const tmp = new T.Vector3(),
  target = new T.Vector3(),
  local = new T.Vector3(),
  point = new T.Vector3()
const quat = new T.Quaternion()
const clamp = T.MathUtils.clamp
const iso = PI * 0.833
// Fit all eight projected corners at the initial oblique angle. Keep this distance
// while the operator orbits, so a change of angle never cancels manual zoom.
function catalogFit(
  size: T.Vector3,
  aspect: number,
  fov: number,
  width: number,
  angle?: Inspection['angle'],
) {
  const sx = Math.sin(angle?.yaw ?? iso),
    cz = Math.cos(angle?.yaw ?? iso),
    sp = Math.sin(angle?.pitch ?? 0.31),
    cp = Math.cos(angle?.pitch ?? 0.31)
  const tan = Math.tan((fov * PI) / 360)
  const span = width <= 1050 ? 0.365 : 0.435
  let d = 0.22
  for (const i of [-0.5, 0.5])
    for (const j of [-0.5, 0.5])
      for (const k of [-0.5, 0.5]) {
        const x = i * size.x,
          y = j * size.y,
          z = k * size.z
        const right = x * cz - z * sx,
          flat = x * sx + z * cz
        const depth = flat * cp + y * sp,
          up = y * cp - flat * sp
        d = Math.max(d, depth + Math.max(Math.abs(right) / (aspect * span), Math.abs(up) / 0.515) / tan)
      }
  return d
}
export class Stage {
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(37, 1, 0.024, 146)
  // The sound listener follows the rendered view, including orbital cameras.
  get listenerAxes() {
    return this.camera.matrixWorld.elements
  }
  private gfx: T.WebGLRenderer
  gpu?: GpuTiming
  private highlights?: ReturnType<typeof highlightPass>
  visionMode: VisionMode = 'balance'
  visionSelection?: string
  visionHit?: ImpactEvent
  vectors = { velocity: true, forces: true, impacts: true }
  private mats = new Materials()
  private env: T.WebGLRenderTarget
  private place?: Foundry
  private rigs: Rig[] = []
  private fx = new Effects()
  private lines = new Vision()
  private prepareIndex = 0
  private now = 0
  private cameraMode: DrawOptions['camera'] = 'free'
  private controls = new AbortController()
  private pointer?: { id: number; x: number; y: number; pan: boolean }
  private yaw = iso
  private pitch = 0.45
  private zoom = 1
  private focus = new T.Vector3()
  private pan = new T.Vector3()
  private aim = 0
  private chaseDistance = 6.45
  private snap = true
  private ray = new T.Raycaster()
  private w = 0
  private h = 0
  private quality = -1
  private screenRatio = 0
  private lost = false
  private disposed = false
  private benchLight?: { position: T.Vector3; intensity: number }
  private shake = 0
  private recoil = new T.Vector3()
  private display?: { time: number; pointer: T.Vector2; filtered: T.Vector2; light?: T.PointLight }
  get showing() {
    return !!this.display
  }
  displayRobot(bp: RobotBlueprint) {
    this.garage(bp, {
      centerX: 0.696,
      reset: true,
      hidden: bp.parts.filter((p) => p.wear?.detached).map((p) => p.id),
    })
    const light = this.place!.root.children.find(
      (o): o is T.PointLight => o instanceof T.PointLight && o.position.x < 0,
    )
    this.display = { time: 0, pointer: new T.Vector2(), filtered: new T.Vector2(), light }
    const fill = this.place!.root.children.find(
      (o): o is T.PointLight => o instanceof T.PointLight && o.position.x > 0,
    )
    if (fill) {
      fill.position.set(1.75, 1.68, -1.94)
      fill.intensity = 13.8
    }
    this.scene.environmentIntensity = 0.54
    // Only the non-shadow-casting work light moves. Cache the stationary shadow.
    this.gfx.shadowMap.autoUpdate = false
    this.gfx.shadowMap.needsUpdate = true
  }
  displayPointer(x: number, y: number) {
    this.display?.pointer.set(clamp(x, -1, 1), clamp(y, -1, 1))
  }
  endDisplay() {
    if (!this.display) return
    this.display = undefined
    this.gfx.shadowMap.autoUpdate = true
    this.scene.environmentIntensity = 0.29
    this.clear()
  }
  private lastPlayer = 0
  private finished = false
  private orbit = 0
  private finishFocus = new T.Vector3()
  private finishAzimuth = 0
  private finishDistance = 4.6
  private fog = 0
  constructor(public canvas: HTMLCanvasElement) {
    const renderer = (this.gfx = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    if (new URLSearchParams(location.search).has('metrics'))
      this.gpu = new GpuTiming(renderer.getContext() as WebGL2RenderingContext)
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.93
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    const pmrem = new T.PMREMGenerator(renderer),
      room = new RoomEnvironment()
    this.env = pmrem.fromScene(room, 0.04)
    room.dispose()
    pmrem.dispose()
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.29
    this.scene.add(this.lines.root, this.fx.root)
    this.bind()
  }
  private bind() {
    const opts = { signal: this.controls.signal }
    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault()
        this.lost = true
      },
      opts,
    )
    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.lost = false
        this.w = 0
        const pmrem = new T.PMREMGenerator(this.gfx),
          room = new RoomEnvironment()
        this.env.dispose()
        this.env = pmrem.fromScene(room, 0.04)
        this.scene.environment = this.env.texture
        room.dispose()
        pmrem.dispose()
      },
      opts,
    )
    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.defaultPrevented || this.cameraMode === 'tactical' || e.button > 2) return
        this.canvas.setPointerCapture(e.pointerId)
        this.pointer = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          pan: this.cameraMode === 'free' && (e.button !== 0 || e.shiftKey),
        }
      },
      opts,
    )
    this.canvas.addEventListener(
      'pointermove',
      (e) => {
        const ptr = this.pointer
        if (!ptr || e.pointerId !== ptr.id) return
        const dx = e.clientX - ptr.x,
          dy = e.clientY - ptr.y
        ptr.x = e.clientX
        ptr.y = e.clientY
        if (ptr.pan) {
          const scale =
            (2 * Math.tan((this.camera.fov * PI) / 360) * this.camera.position.distanceTo(this.focus)) /
            Math.max(this.h, 1)
          this.pan.addScaledVector(tmp.setFromMatrixColumn(this.camera.matrixWorld, 0), -dx * scale)
          this.pan.addScaledVector(tmp.setFromMatrixColumn(this.camera.matrixWorld, 1), dy * scale)
        } else {
          this.yaw -= dx * 0.008
          this.pitch = clamp(this.pitch + dy * 0.006, this.place?.theme ? 0.1 : -1.55, 1.55)
        }
      },
      opts,
    )
    for (const ev of ['pointerup', 'lostpointercapture', 'pointercancel'])
      this.canvas.addEventListener(
        ev,
        () => {
          this.pointer = undefined
        },
        opts,
      )
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts)
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0014), this.place?.theme ? 0.32 : 0.045, 2.2)
      },
      { ...opts, passive: false },
    )
  }
  resetImpacts() {
    this.fx.reset()
    this.shake = 0
    this.recoil.setScalar(0)
  }
  private clear() {
    this.gpu?.clear()
    this.fx.reset()
    this.fx.root.visible = false
    this.benchLight = undefined
    this.place?.dispose()
    this.place = undefined
    for (const rig of this.rigs) rig.dispose()
    this.rigs = []
    this.pointer = undefined
    this.finished = false
    this.shake = 0
    this.recoil.setScalar(0)
    this.visionSelection = undefined
    this.visionHit = undefined
    this.lines.reset()
    this.lines.finish()
  }
  view(kind: 'front' | 'top' | 'bottom' | 'side' | 'iso' | 'inside') {
    this.yaw = kind === 'front' ? PI : kind === 'side' ? H : kind === 'iso' ? iso : 0
    this.pitch = kind === 'top' ? 1.569 : kind === 'bottom' ? -1.569 : kind === 'iso' ? 0.31 : 0
    this.zoom = kind === 'inside' ? 0.06 : 1
    this.pan.setScalar(0)
    this.snap = true
  }
  garage(bp: RobotBlueprint, options: GarageOptions = {}) {
    this.lastPlayer = 0
    if (!this.place || this.place.theme !== 0) {
      this.clear()
      this.place = new Foundry(this.scene, this.mats, -1)
      this.place.quality(Math.max(0, this.quality))
      this.cameraMode = 'free'
    }
    const reset = options.reset || this.rigs[0]?.bp.id !== bp.id
    if (!this.rigs[0]) {
      this.rigs = [new Rig(bp, this.mats, true)]
      this.scene.add(this.rigs[0].root)
    }
    const rig = this.rigs[0]
    // Rake the existing white key across the workpiece. Both captures share
    // the same light direction, regardless of which parts have broken away.
    const angle = options.inspection?.angle
    const key = this.place.key
    if (angle) {
      this.benchLight ??= { position: key.position.clone(), intensity: key.intensity }
      const side = angle.yaw + 1.24
      key.position.set(8 * Math.sin(side), angle.pitch < 0 ? -3 : 3, 8 * Math.cos(side))
      key.intensity = 3.6
    } else if (this.benchLight) {
      key.position.copy(this.benchLight.position)
      key.intensity = this.benchLight.intensity
      this.benchLight = undefined
    }
    rig.rebuild(bp, options)
    if (reset) {
      this.view('iso')
      if (options.inspection?.angle) {
        this.yaw = options.inspection.angle.yaw
        this.pitch = options.inspection.angle.pitch
      }
    }
    // Reuse the garage's receiving turntable. Only scale its footprint in catalog
    // views. Leave the floor, lights, grid, collision sizes and model at world scale.
    const platform = this.place.terrain.children.find(
      (o) => o instanceof T.Mesh && o.receiveShadow && o.material === this.mats.base,
    )
    if (platform) {
      const scale = options.catalog
        ? Math.min(1, Math.max(0.18, Math.hypot(rig.size.x, rig.size.z) * 0.28))
        : 1
      platform.scale.set(scale, 1, scale)
    }
    this.place.terrain.position.set(rig.center.x, rig.floor - 0.109, rig.center.z)
    if (this.place.grid) this.place.grid.visible = !!options.grid
  }
  match(config: MatchConfig) {
    this.clear()
    this.prepareIndex = 0
    this.fx.root.visible = true
    this.place = new Foundry(this.scene, this.mats, config.arena)
    this.fog = (this.scene.fog as T.FogExp2).density
    this.place.quality(Math.max(0, this.quality))
    this.rigs = config.robots.map((bp, i) => {
      const rig = new Rig(bp, this.mats, i === 0 || this.quality >= 3, true)
      this.scene.add(rig.root)
      return rig
    })
    this.view('top')
    this.cameraMode = 'free'
    this.pitch = 0.414
    this.lastPlayer = 0
  }
  private size(q: number) {
    const w = Math.max(1, this.canvas.clientWidth),
      h = Math.max(1, this.canvas.clientHeight)
    if (w !== this.w || h !== this.h || this.quality !== q || this.screenRatio !== window.devicePixelRatio) {
      this.screenRatio = window.devicePixelRatio
      this.w = w
      this.h = h
      this.quality = q
      // The HDR scene is already capped at 1.5. A larger *output* target
      // only stretches that same image through a second filter on Retina.
      const hdr = q === 3 && this.gfx.extensions.has('EXT_color_buffer_float')
      this.gfx.setPixelRatio(Math.min(this.screenRatio, [0.69, 1, 1.35, hdr ? 1.5 : 1.85][q]))
      this.gfx.setSize(w, h, false)
      this.gfx.shadowMap.enabled = q > 0
      if (hdr) {
        this.highlights ??= highlightPass(this.gfx, this.scene, this.camera)
        this.highlights.size(w, h)
      } else if (this.highlights) {
        this.highlights.dispose()
        this.highlights = undefined
      }
      this.place?.quality(q)
      this.camera.aspect = w / h
    }
  }
  private finishCamera(frame: ReplayFrame, player: number, dt: number) {
    const rig = this.rigs[player],
      bot = frame.robots[player],
      c = this.camera
    if (!this.finished) {
      this.finished = true
      this.orbit = 0
      this.pan.setScalar(0)
      this.zoom = 1
      this.pitch = 0.408
      this.yaw = 0
      this.cameraMode = 'free'
      const remain = bot.parts.filter((p) => !p.detached && p.p[1] > -0.5)
      // After a ring-out the core can be below the platform. Prefer the player's
      // own remaining visible fragments instead of moving anything for the shot.
      const visible = remain.length ? remain : bot.parts.filter((p) => p.p[1] > -0.5)
      this.finishFocus.fromArray(bot.com)
      if (visible.length) {
        const bounds = new T.Box3()
        for (const p of visible) bounds.expandByPoint(tmp.fromArray(p.p))
        bounds.getCenter(this.finishFocus)
        if (!remain.length) this.finishFocus.fromArray(visible[0].p)
      }
      this.finishFocus.y = Math.max(0.34, this.finishFocus.y)
      const longest = Math.max(rig.size.x, rig.size.y, rig.size.z)
      this.finishDistance = clamp(longest * 1.52, 3.36, 6.9)
      const forward = tmp.set(0, 0, -1).applyQuaternion(quat.fromArray(bot.q))
      const angle = Math.atan2(forward.x, forward.z)
      let best = -Infinity
      // Choose the most legible front quarter, preferring an unobstructed view
      // over empty space if opponents or the side rail are in the way.
      for (let i = 0; i < 24; i++) {
        const a = angle + (i * PI) / 12
        const d = this.finishDistance * 0.91
        const eye = target.copy(this.finishFocus).add(tmp.set(d * Math.sin(a), 0, d * Math.cos(a)))
        const margin = 12.7 - Math.max(Math.abs(eye.x), Math.abs(eye.z))
        let score = 2 * Math.cos(a - angle) + Math.abs(Math.sin(a - angle)) * 1.52 + Math.min(margin, 1) * 7
        for (const other of frame.robots) {
          if (other === bot || other.com[1] < 0) continue
          const dir = tmp.fromArray(other.com).sub(this.finishFocus)
          const along = dir.x * Math.sin(a) + dir.z * Math.cos(a)
          if (along > 0 && along < d) {
            const cross = Math.abs(dir.x * Math.cos(a) - dir.z * Math.sin(a))
            score -= Math.max(0, 2.16 - cross) * 3.5
          }
        }
        if (score > best) {
          this.finishAzimuth = a
          best = score
        }
      }
    }
    if (!this.pointer) this.orbit += dt * 0.19
    const a = this.finishAzimuth + this.yaw + 0.43 * Math.sin(this.orbit)
    this.focus.copy(this.finishFocus).add(this.pan)
    const d = this.finishDistance * this.zoom
    const r = d * Math.cos(this.pitch)
    c.position.set(r * Math.sin(a), d * Math.sin(this.pitch), r * Math.cos(a)).add(this.focus)
    const span = Math.max(Math.abs(c.position.x), Math.abs(c.position.z))
    if (span > 12.28) c.position.y = Math.max(c.position.y, 2.56 + (span - 12.28) * 0.44)
    c.position.x = clamp(c.position.x, -13, 13)
    c.position.z = clamp(c.position.z, -13, 13)
    c.fov = 41
    c.setViewOffset(this.w, this.h, -0.17 * this.w, 0, this.w, this.h)
    c.updateProjectionMatrix()
    c.lookAt(this.focus)
    c.updateMatrixWorld()
  }
  private setCamera(frame: ReplayFrame | null, options: DrawOptions, dt: number, player: number) {
    const rig = this.rigs[player],
      garage = !this.place!.theme
    const mode = garage ? 'free' : (options.camera ?? 'follow')
    if (!garage) {
      const tactical = mode === 'tactical' && !options.finish
      ;(this.scene.fog as T.FogExp2).density = tactical ? 0.005 : this.fog
      this.gfx.toneMappingExposure = tactical ? 1.34 : options.finish ? 1.09 : 0.93
      if (options.finish && frame) {
        this.finishCamera(frame, player, dt)
        return
      }
    } else this.gfx.toneMappingExposure = rig.garage.catalog ? 1.05 : 0.93
    const changed = this.cameraMode !== mode || this.lastPlayer !== player || this.finished
    this.finished = false
    if (changed) {
      this.cameraMode = mode
      this.lastPlayer = player
      this.pan.setScalar(0)
      this.zoom = 1
      this.pitch = 0.385
      this.yaw = this.aim
      this.snap = true
    }
    const c = this.camera
    c.fov = garage ? 35 : mode === 'tactical' ? 40 : 53
    const center = this.display ? (this.w < 950 ? 0.73 : 0.695) : garage ? (rig.garage.centerX ?? 0.5) : 0.5
    c.setViewOffset(this.w, this.h, (0.5 - center) * this.w, 0, this.w, this.h)
    c.updateProjectionMatrix()
    if (mode === 'tactical') {
      const height = 39 * Math.max(1, 1.07 / c.aspect) * Math.max(0.62, this.zoom)
      this.focus.set(0, 0, 0)
      c.position.set(0, height, 2)
      c.lookAt(0, 0, 0)
      if (this.place) this.place.terrain.visible = true
      this.snap = false
      c.updateMatrixWorld()
      return
    }
    const bot = frame?.robots[player]
    let distance = 1
    if (garage) {
      const fit = Math.max(0.44, rig.size.x, rig.size.z, rig.size.y * 1.25)
      distance = fit * Math.max(1.88, 3.04 / c.aspect) * this.zoom
      if (rig.garage.catalog)
        distance = catalogFit(rig.size, c.aspect, c.fov, this.w, rig.garage.inspection?.angle) * this.zoom
      else if (rig.bp.id === 'display' || rig.bp.id === 'box') distance *= 1.34
      if (rig.garage.autoRotate && !this.pointer && !options.paused) this.yaw += dt * 0.21
      target.copy(rig.center).add(this.pan)
      const show = this.display
      if (show) {
        const t = (show.time += dt)
        show.filtered.lerp(show.pointer, 1 - Math.exp(-dt * 2.4))
        this.yaw = PI + 0.59 + 0.24 * Math.sin(t * 0.176 - 0.6) + show.filtered.x * 0.073
        this.pitch = 0.249 + 0.052 * Math.cos(0.205 * t) + show.filtered.y * 0.034
        const width = this.w < 950 ? 0.48 : 0.54
        distance = Math.max(
          fit * 1.16,
          (Math.hypot(rig.size.x, rig.size.z) * 0.85) / (width * c.aspect * 2 * Math.tan((c.fov * PI) / 360)),
          rig.size.y * 3.06,
        )
        distance *= 1 + 0.035 * Math.sin(0.21 * t)
        target.y += rig.size.y * 0.08
        this.gfx.toneMappingExposure = 1.08
        if (show.light) {
          show.light.position.x = -2.1 + Math.sin(0.48 * t) * 0.96
          show.light.position.z = 1.82 + 0.61 * Math.cos(0.33 * t)
          show.light.intensity = 10.8 + 2.1 * Math.sin(0.48 * t)
        }
      }
      if (rig.bp.id === 'box')
        target.y += T.MathUtils.smootherstep(rig.garage.opening ?? 0, 0.14, 0.79) * 0.241
      this.place!.terrain.visible = this.pitch >= -0.017
      rig.shadow.visible = this.pitch >= -0.017
      this.place!.dust.rotation.y += dt * 0.004
    } else if (bot) {
      tmp.set(0, 0, 1).applyQuaternion(quat.fromArray(bot.q))
      if (tmp.x * tmp.x + tmp.z * tmp.z > 0.18) this.aim = Math.atan2(tmp.x, tmp.z)
      const strike = mode === 'follow' ? options.strike : undefined
      if (strike && Math.hypot(strike.n[0], strike.n[2]) > 0.35) {
        this.aim = Math.atan2(strike.n[2], -strike.n[0]) + 0.22
        if (strike.p[0] * Math.sin(this.aim) + strike.p[2] * Math.cos(this.aim) > 0) this.aim += PI
      }
      const speed = Math.hypot(bot.v[0], bot.v[2])
      if (mode === 'follow') {
        if (!this.pointer) {
          const delta = this.aim - this.yaw
          this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (this.snap ? 1 : 1 - Math.exp(-6.2 * dt))
        }
        target.fromArray(bot.p).add(tmp.set(-Math.sin(this.yaw) * 0.96, 0.38, -Math.cos(this.yaw) * 0.96))
        if (strike) target.lerp(tmp.fromArray(strike.p), 0.78)
      } else if (this.snap) target.fromArray(bot.p)
      else target.copy(this.focus).sub(local)
      target.add(this.pan)
      local.copy(this.pan)
      const desired = strike ? 4.8 : 6.45 + Math.min(speed * 0.12, 1.5)
      this.chaseDistance += (desired - this.chaseDistance) * (this.snap ? 1 : 1 - Math.exp(-5 * dt))
      distance = (mode === 'follow' ? this.chaseDistance : 6.8) * this.zoom
    }
    this.focus.lerp(target, this.snap || garage || mode === 'free' ? 1 : 1 - Math.exp(-16 * dt))
    // Offset only the rendered viewpoint during the existing countdown.
    // The chase camera remains aligned, including the first controllable frame.
    const intro =
      bot && mode === 'follow' && !options.vision && !options.xray ? clamp(options.intro ?? 0, 0, 1) : 0
    const ramp = T.MathUtils.smootherstep(intro, 0, 0.81)
    if (bot && intro > 0) {
      this.focus.lerp(
        target.fromArray(bot.p).add(point.set(-Math.sin(this.aim) * 0.29, 0.12, -Math.cos(this.aim) * 0.29)),
        ramp,
      )
      distance = T.MathUtils.lerp(distance, Math.max(3.5, rig.size.length() * 0.99), ramp)
    }
    const yaw = this.yaw + ramp * (1.83 + 0.64 * intro),
      pitch = this.pitch + (0.154 - this.pitch) * ramp
    const cp = Math.cos(pitch)
    const eye = tmp
      .set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp)
      .multiplyScalar(distance)
      .add(this.focus)
    if (!garage) {
      // Raise the view over the arena rail instead of letting it clip through a wall.
      const margin = Math.max(Math.abs(eye.x), Math.abs(eye.z))
      if (margin > 12.3) {
        eye.y = Math.max(eye.y, 2.98 + (margin - 12.3) * 0.53)
        eye.x = clamp(eye.x, -13.5, 13.5)
        eye.z = clamp(eye.z, -13.5, 13.5)
      }
      eye.y = clamp(eye.y, 0.24, 16)
      const k = options.paused || mode !== 'follow' ? 0 : (options.shake ?? 0.5) * this.shake
      eye.addScaledVector(this.recoil, k * 0.69)
      eye.y += k * 0.53 * Math.sin(this.now * 0.057)
      eye.x += k * 0.36 * Math.cos(this.now * 0.037)
    }
    c.position.copy(eye)
    c.lookAt(this.focus)
    this.snap = false
    c.updateMatrixWorld()
  }
  draw(frame: ReplayFrame | null, options: DrawOptions = {}) {
    if (this.disposed || !this.place || this.lost || !this.rigs.length) return
    const now = performance.now(),
      dt = Math.min(0.066, (now - this.now) / 1000)
    this.now = now
    this.size(clamp(Math.floor(options.quality ?? 1), 0, 3))
    const player = clamp(options.player ?? 0, 0, this.rigs.length - 1)
    const rig = this.rigs[player],
      garage = !this.place.theme
    const vision = !!(options.vision || rig.garage.vision),
      mode = vision ? (garage ? 'balance' : this.visionMode) : undefined,
      xray = !!(options.xray || rig.garage.xray || mode === 'damage')
    this.lines.reset()
    if (garage) {
      if (!this.display) rig.style(xray)
      if (vision && !rig.support) rig.support = staticBalance(analyze(rig.bp))
    } else if (frame) {
      const t = clamp(options.alpha ?? 1, 0, 1)
      this.place.update(frame.hazards, options.prev?.hazards, t, frame.tick)
      for (let i = 0; i < frame.robots.length; i++) {
        const bot = frame.robots[i],
          visible = i === player
        this.rigs[i]?.update(
          bot,
          options.prev?.robots[i],
          t,
          xray && visible,
          visible ? options.strike?.part : undefined,
          options.prev ? (frame.tick - options.prev.tick) / 60 : 0,
        )
      }
      if (!options.paused) {
        this.shake *= Math.exp(-dt * 19)
        for (const ev of frame.events) {
          if (ev.robot !== player) continue
          const { band, critical } = classifyImpact(ev)
          const kick =
            band === 'heavy'
              ? 0.18 + 0.115 * clamp((ev.impulse - 300) / 1600, 0, 1)
              : critical
                ? 0.16
                : band === 'medium'
                  ? 0.089
                  : band === 'light'
                    ? 0.012
                    : 0
          if (kick > this.shake) {
            this.shake = kick
            this.recoil.fromArray(ev.n).normalize()
          }
        }
      }
    } else return
    this.setCamera(frame, options, dt, player)
    this.lines.rig(
      rig,
      garage ? undefined : frame?.robots[player],
      mode,
      xray,
      this.camera,
      this.h,
      this.vectors,
      garage ? undefined : this.visionSelection,
      this.visionHit?.robot === player ? this.visionHit : undefined,
    )
    this.lines.finish()
    if (!garage && frame) {
      const tick = options.prev
        ? T.MathUtils.lerp(options.prev.tick, frame.tick, options.alpha ?? 1)
        : frame.tick
      this.fx.update(frame, this.rigs, this.camera, this.quality, options.flashes !== false, tick)
      // Spread first-use shader, buffer and seam preparation over the countdown.
      // No simulated events, timers or extra rendering passes are required.
      if (frame.tick === 0 && !vision && !xray && !options.paused) {
        const index = this.prepareIndex++
        const count = this.fx.prepare(index)
        if (index >= count && !this.lines.prepare(index - count)) rig.prepareNextContour()
      }
    }
    this.place.cull(this.camera, this.focus, garage)
    this.gpu?.begin()
    if (this.highlights) this.highlights.draw(dt)
    else this.gfx.render(this.scene, this.camera)
    this.gpu?.end()
  }
  private cast(x: number, y: number) {
    const rect = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(
      new T.Vector2(((x - rect.left) * 2) / rect.width - 1, 1 - ((y - rect.top) * 2) / rect.height),
      this.camera,
    )
  }
  pick(x: number, y: number): { id: string; point: V; normal: V } | null {
    const rig = this.rigs[this.lastPlayer]
    if (!rig) return null
    this.cast(x, y)
    const hit = this.ray.intersectObjects(
      [...rig.pieces.values()].filter((p) => p.root.visible).flatMap((p) => p.meshes),
      false,
    )[0]
    if (!hit || !hit.face) return null
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    // Resolve bevels and smooth tread faces to the nearest construction-grid face.
    const ord = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    const axis = ord.indexOf(Math.max(...ord))
    const unit: V = [0, 0, 0]
    unit[axis] = Math.sign(normal.getComponent(axis))
    return { id: hit.object.userData.part, point: hit.point.toArray(), normal: unit }
  }
  plane(x: number, y: number, height: number): V | null {
    this.cast(x, y)
    const p = this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -height), point)
    return p ? p.toArray() : null
  }
  inspectionPoint(hit: Dent) {
    const rig = this.rigs[0]
    const part = rig.pieces.get(rig.bp.parts[0].id)!
    for (const mesh of part.meshes) {
      const contact = surfaceDents(mesh, [hit])[0]
      if (contact) {
        // Centre the shared strip halfway along the displayed indentation.
        const centre = new T.Vector3(...contact.p)
        const gain = inspectionGain(parts[part.data.type].material)
        centre.addScaledVector(new T.Vector3(...hit.n).normalize(), hit.depth * gain * 0.5)
        return mesh.localToWorld(centre).toArray() as V
      }
    }
  }
  project(p: V) {
    point.fromArray(p).project(this.camera)
    return {
      x: (point.x + 1) * this.w * 0.5,
      y: (1 - point.y) * this.h * 0.5,
      visible: Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1,
    }
  }
  stats() {
    const { render, memory } = this.gfx.info
    return {
      calls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
    }
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.controls.abort()
    this.clear()
    this.fx.dispose()
    this.lines.dispose()
    this.mats.dispose()
    this.env.dispose()
    this.highlights?.dispose()
    this.gfx.dispose()
  }
}
