// SI units, right handed, Y up, forward -Z. q = xyzw. Local p is the part centre.
// PartInstance.rot = XYZ integer quarter turns. Runtime p/q are WORLD coordinates.
export type V = [number, number, number]
export type Q = [number, number, number, number]
export type Lang = 'ru' | 'en'
export type Category =
  | 'core'
  | 'frame'
  | 'armor'
  | 'wheel'
  | 'track'
  | 'motor'
  | 'battery'
  | 'rotor'
  | 'weapon'
  | 'joint'
  | 'thrust'
  | 'special'
export interface PartDefinition {
  id: string
  cat: Category
  ru: string
  en: string
  size: V
  mass: number
  price: number
  material: string
  hp: number
  strength: number
  power: number
  force: number
  speed: number
  heat: number
  range: number
  capacity: number
  grip: number
  magnetic: boolean
}
export interface Dent {
  p: V
  n: V
  depth: number
  radius: number
} // part-local, n points inward
export interface Wear {
  hp: number
  function: number
  detached: boolean
  dents: Dent[]
} // hp & function 0..1
export interface PartInstance {
  id: string
  type: string
  p: V
  rot: V
  color?: string
  finish?: string
  decal?: string
  group?: number
  direction?: number
  limit?: number
  wear?: Wear
}
export interface Connection {
  id: string
  a: string
  b: string
  p: V
  strength: number
  health: number
  type: string
}
export interface RobotBlueprint {
  version: 1
  id: string
  name: string
  color: string
  parts: PartInstance[]
  connections: Connection[]
}
export type Mode = 'duel' | 'ffa' | 'lab' | 'sandbox' | 'survival' | 'tournament' | 'challenge' | 'showcase'
export interface ArenaDefinition {
  id: number
  family: number
  name: string
  variant: string
  ru: string
  en: string
  gravity: number
  grip: number
}
export interface MatchConfig {
  id: string
  mode: Mode
  robots: RobotBlueprint[]
  arena: number
  duration: number
  seed: number
  difficulty: number // 0..2
  challenge?: number
  gravity?: number
  grip?: number
  wind?: number
  ceiling?: number
}
export interface Input {
  drive: number
  turn: number
  lift: number
  pitch: number
  roll: number
  primary: boolean
  secondary: boolean
  third: boolean
  boost: boolean
  brake: boolean
  manual: boolean
  gravitySwitch?: boolean
} // positive drive forward, turn RIGHT, lift UP
export function idle(): Input {
  return {
    drive: 0,
    turn: 0,
    lift: 0,
    pitch: 0,
    roll: 0,
    primary: false,
    secondary: false,
    third: false,
    boost: false,
    brake: false,
    manual: false,
  }
}
export interface Pose {
  p: V
  q: Q
}
export interface PartState extends Wear, Pose {
  id: string
  jaws?: [Pose, Pose]
  rpm: number
  angle: number
  load: number
  thrust: number
  temp: number
  active: boolean
}
export interface RobotRuntime extends Pose {
  parts: PartState[]
  com: V
  v: V
  w: V
  mass: number
  energy: number
  capacity: number
  power: number
  temp: number
  score: number
  out: string
  immobilized: number
  connections: Connection[]
}
export interface Hazard extends Pose {
  id: string
  kind: string
  size: V
  active: boolean
  warn: boolean
}
export interface ImpactEvent {
  id: string
  tick: number
  kind: string
  robot: number
  attacker: number
  part: string
  p: V
  n: V
  impulse: number
  damage: number
}
export type DamageEvent = ImpactEvent
export type DetachEvent = ImpactEvent
export interface ReplayFrame {
  tick: number
  robots: RobotRuntime[]
  hazards: Hazard[]
  events: ImpactEvent[]
  gravity: number
  done: boolean
  winner: number
}
