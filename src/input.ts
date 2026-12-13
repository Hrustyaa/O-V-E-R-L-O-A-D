import { idle, type Input, type Lang } from './shared'
export const keys = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  primary: 'Space',
  secondary: 'KeyE',
  third: 'KeyQ',
  boost: 'ShiftLeft',
  brake: 'KeyB',
  lift: 'KeyR',
  down: 'KeyF',
  pitch: 'ArrowUp',
  dive: 'ArrowDown',
  roll: 'ArrowLeft',
  bank: 'ArrowRight',
  manual: 'KeyM',
  gravity: 'KeyG',
  camera: 'KeyC',
  vision: 'KeyV',
  xray: 'KeyX',
  photo: 'KeyH',
  pause: 'Escape',
  step: 'Period',
}
export type Action = keyof typeof keys
export type Options = {
  lang: Lang
  quality: number
  shake: number
  muted?: boolean
  music: number
  effects: number
  ui: number
  flashes: boolean
  slow: boolean
  deadzone: number
  keys: typeof keys
}
export function loadOptions(): Options {
  const defaults: Options = {
    lang: 'ru',
    quality: 2,
    shake: 0.55,
    music: 0.42,
    effects: 0.75,
    ui: 0.65,
    flashes: true,
    slow: true,
    deadzone: 0.16,
    keys: { ...keys },
  }
  try {
    const stored = JSON.parse(localStorage.getItem('overload-1') || '{}')
    for (const k of ['music', 'effects', 'ui', 'shake', 'deadzone', 'quality'] as const)
      if (typeof stored[k] === 'number')
        defaults[k] = Math.max(0, Math.min(stored[k], k === 'quality' ? 3 : 1))
    for (const k of ['flashes', 'slow', 'muted'] as const)
      if (typeof stored[k] === 'boolean') defaults[k] = stored[k]
    defaults.quality = Math.round(defaults.quality)
    defaults.deadzone = Math.min(defaults.deadzone, 0.5)
    if (stored.lang === 'en') defaults.lang = 'en'
    for (const k of Object.keys(keys) as Action[])
      if (typeof stored.keys?.[k] === 'string') defaults.keys[k] = stored.keys[k]
  } catch {}
  return defaults
}
export function keyName(s: string) {
  return s
    .replace(/^Key|^Digit/, '')
    .replace('ShiftLeft', 'Shift')
    .replace('ControlLeft', 'Ctrl')
    .replace('Escape', 'Esc')
    .replace('Period', '.')
}
export class Controller {
  held = new Set<string>()
  previous = new Set<number>()
  manual = false
  enabled = false
  onAction?: (action: Action) => void
  constructor(
    readonly element: HTMLCanvasElement,
    public options: Options,
  ) {
    window.addEventListener('keydown', this.press)
    window.addEventListener('keyup', this.release)
    window.addEventListener('blur', this.reset)
    element.addEventListener('mousedown', this.mouse)
    window.addEventListener('mouseup', this.up)
    document.addEventListener('pointerlockchange', this.reset)
  }
  act(key: Action) {
    if (key === 'manual') this.manual = !this.manual
    this.onAction?.(key)
  }
  press = (e: KeyboardEvent) => {
    if (
      !this.enabled ||
      (e.ctrlKey && e.code !== 'ControlLeft') ||
      e.metaKey ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return
    const key = (Object.keys(keys) as Action[]).find((k) => this.options.keys[k] === e.code)
    if (!key) return
    e.preventDefault()
    if (e.repeat) return
    this.held.add(e.code)
    this.act(key)
  }
  release = (e: KeyboardEvent) => this.held.delete(e.code)
  reset = () => this.held.clear()
  mouse = (e: MouseEvent) => {
    if (this.enabled) this.held.add('Mouse' + e.button)
  }
  up = (e: MouseEvent) => this.held.delete('Mouse' + e.button)
  // Embedded hosts may expose the API but forbid polling via Permissions Policy.
  private padBlocked = false
  private gamepad() {
    if (this.padBlocked) return
    try {
      return navigator.getGamepads?.().find(Boolean)
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'SecurityError')) throw err
      this.padBlocked = true
    }
  }
  sample(): Input {
    const g = this.gamepad()
    const btn = (n: number) => !!g?.buttons[n]?.pressed
    const axis = (i: number) => {
      const n = g?.axes[i] || 0
      return Math.abs(n) > this.options.deadzone ? n : 0
    }
    const pressed = (a: Action) => this.held.has(this.options.keys[a])
    const value = (a: Action, b: Action) => +pressed(a) - +pressed(b)
    for (const [i, a] of [
      [9, 'pause'],
      [4, 'camera'],
      [10, 'vision'],
      [11, 'xray'],
    ] as const) {
      if (btn(i) && !this.previous.has(i)) this.act(a)
      if (btn(i)) this.previous.add(i)
      else this.previous.delete(i)
    }
    if (!this.enabled) return idle()
    return {
      drive: value('forward', 'back') || -axis(1),
      turn: value('right', 'left') || axis(0),
      lift: value('lift', 'down') || +btn(5) - +btn(1),
      pitch: value('pitch', 'dive') || -axis(3),
      roll: value('roll', 'bank') || axis(2),
      manual: this.manual,
      boost: pressed('boost') || btn(7),
      brake: pressed('brake') || btn(6),
      gravitySwitch: pressed('gravity') || btn(12),
      primary: pressed('primary') || this.held.has('Mouse0') || btn(0),
      secondary: pressed('secondary') || this.held.has('Mouse2') || btn(2),
      third: pressed('third') || btn(3),
    }
  }
}
