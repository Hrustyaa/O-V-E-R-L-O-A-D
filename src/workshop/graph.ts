import { parts } from '../catalog'
import type { Category, Connection, PartInstance, RobotBlueprint, V } from '../shared'
import { array, check, id, label, numberIn, object, paint } from './check'
import { hull, margin, type Foot } from './stability'
import type { Term } from './i18n'

export const MAX_MASS = 500,
  MAX_COST = 25000,
  MAX_PARTS = 96,
  MAX_JOINTS = 12
export const SANDBOX_PARTS = 144
export const GRID = 0.25
export const finishes = ['matte', 'gloss', 'metal']
export const decals = ['07', 'stripe', 'overload', 'danger']

// These are function declarations because factory blueprints in content.ts
// call connections() during catalogue initialization.
export function rotate(v: V, rot: V): V {
  let [x, y, z] = v
  for (let i = 0; i < ((rot[2] % 4) + 4) % 4; i++) [x, y] = [-y, x]
  for (let i = 0; i < ((rot[1] % 4) + 4) % 4; i++) [x, z] = [z, -x]
  for (let i = 0; i < ((rot[0] % 4) + 4) % 4; i++) [y, z] = [-z, y]
  return [x, y, z]
}
export function extent(part: PartInstance): V {
  return rotate(parts[part.type].size, part.rot).map(Math.abs) as V
}

function terminal(category: Category) {
  return ['wheel', 'track', 'rotor', 'weapon', 'thrust'].includes(category)
}
function bounds(p: PartInstance) {
  const size = extent(p)
  const lower = size.map((s, i) => p.p[i] - s / 2)
  const upper = size.map((s, i) => p.p[i] + s / 2)
  return { lower, upper, size }
}

function scan(items: PartInstance[]) {
  const geometry = items.map(bounds)
  const links: Connection[] = []
  const mounts = new Map<string, { link: Connection; area: number }>()
  let overlap = false,
    rejected = false
  for (let i = 0; i < items.length; i++) {
    const a = items[i],
      A = geometry[i],
      da = parts[a.type]
    for (let j = 0; j < i; j++) {
      const b = items[j],
        B = geometry[j],
        db = parts[b.type]
      const d = A.size.map((_, k) => Math.min(A.upper[k], B.upper[k]) - Math.max(A.lower[k], B.lower[k]))
      if (d.some((v) => v < -1e-5)) continue
      const touching = d.filter((v) => v <= 1e-5).length
      if (touching === 0) {
        overlap = true
        continue
      }
      if (touching !== 1) continue
      const axis = d.findIndex((v) => v <= 1e-5)
      const first = terminal(da.cat),
        second = terminal(db.cat)
      const canAttach = (p: PartInstance, cat: Category) => {
        if (cat === 'wheel' || cat === 'track') return !!rotate([1, 0, 0], p.rot)[axis]
        return true
      }
      if ((first && second) || !canAttach(a, da.cat) || !canAttach(b, db.cat)) {
        rejected = true
        continue
      }
      const p = d.map((len, k) => Math.max(A.lower[k], B.lower[k]) + len / 2) as V
      const area = d[(axis + 1) % 3] * d[(axis + 2) % 3]
      const type = first || second ? 'mount' : da.cat === 'joint' || db.cat === 'joint' ? 'joint' : 'weld'
      const link: Connection = {
        id: [a.id, b.id].sort().join('/'),
        a: a.id,
        b: b.id,
        type,
        p,
        strength: Math.min(da.strength, db.strength) * Math.min(1.3, 0.75 + 2 * area),
        health: 1,
      }
      // A mobile module is not a structural brace between adjacent panels.
      if (first || second) {
        const key = first ? a.id : b.id
        const prev = mounts.get(key)
        if (!prev || prev.area < area || (prev.area === area && link.id < prev.link.id))
          mounts.set(key, { link, area })
      } else links.push(link)
    }
  }
  for (const item of mounts.values()) links.push(item.link)
  return { links, overlap, rejected }
}

export function connections(items: PartInstance[]) {
  return scan(items).links
}
export function islands(items: PartInstance[], edges: Connection[]) {
  const neighbors = new Map(items.map((p) => [p.id, [] as string[]]))
  const unseen = new Map(items.map((p) => [p.id, p]))
  for (const edge of edges)
    if (edge.health > 0) {
      neighbors.get(edge.a)?.push(edge.b)
      neighbors.get(edge.b)?.push(edge.a)
    }
  const groups: PartInstance[][] = []
  for (const start of items) {
    if (!unseen.has(start.id)) continue
    const group = [start]
    unseen.delete(start.id)
    for (const p of group)
      for (const target of neighbors.get(p.id)!) {
        const child = unseen.get(target)
        if (child) {
          group.push(child)
          unseen.delete(target)
        }
      }
    groups.push(group)
  }
  return groups
}

export function analyze(bp: RobotBlueprint) {
  let mass = 0,
    cost = 0,
    power = 0,
    capacity = 0,
    draw = 0,
    lift = 0,
    drive = 0,
    speed = 0,
    active = 0
  const com: V = [0, 0, 0],
    inertia: V = [0, 0, 0],
    lo: V = [Infinity, Infinity, Infinity],
    hi: V = [-Infinity, -Infinity, -Infinity]
  const supports: Foot[] = []
  const items = bp.parts.filter((p) => !p.wear?.detached)
  const boxes = items.map(bounds)
  items.forEach((p, i) => {
    const d = parts[p.type],
      box = boxes[i],
      efficiency = p.wear?.function ?? 1
    mass += d.mass
    cost += d.price
    if (d.cat === 'battery') {
      power += d.power * efficiency
      capacity += d.capacity * efficiency
    } else draw += d.power
    if (d.cat === 'thrust' && d.id !== 'booster') lift += d.force * rotate([0, 1, 0], p.rot)[1] * efficiency
    if (d.cat === 'motor') {
      drive += d.force * efficiency
      speed = Math.max(speed, d.speed * efficiency)
    }
    if (['rotor', 'weapon', 'joint'].includes(d.cat)) active++
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], box.lower[k])
      hi[k] = Math.max(hi[k], box.upper[k])
      com[k] += p.p[k] * d.mass
    }
  })
  for (let k = 0; k < 3; k++) if (mass > 0) com[k] /= mass
  items.forEach((p, i) => {
    const d = parts[p.type],
      box = boxes[i]
    for (let k = 0; k < 3; k++) {
      const a = (k + 1) % 3,
        b = (k + 2) % 3
      inertia[k] +=
        d.mass *
        ((box.size[a] ** 2 + box.size[b] ** 2) / 12 + (p.p[a] - com[a]) ** 2 + (p.p[b] - com[b]) ** 2)
    }
    if (box.lower[1] > lo[1] + 0.015) return
    if (d.cat === 'wheel') supports.push({ x: p.p[0], z: p.p[2] })
    else
      for (const x of [box.lower[0], box.upper[0]])
        for (const z of [box.lower[2], box.upper[2]]) supports.push({ x, z })
  })
  const polygon = hull(supports)
  const size = hi.map((x, i) => (mass > 0 ? x - lo[i] : 0)) as V
  return {
    mass,
    cost,
    com,
    inertia,
    size,
    power,
    capacity,
    draw,
    lift,
    drive,
    speed,
    active,
    runtime: draw ? capacity / draw : 0,
    margin: margin(polygon, { x: com[0], z: com[2] }),
    hull: polygon,
  }
}

export function validate(bp: RobotBlueprint, sandbox = false): Term[] {
  const errors: Term[] = []
  const items = bp.parts
  const count = (category: Category) => items.filter((p) => parts[p.type].cat === category).length
  const { links, overlap, rejected } = scan(items)
  const stats = analyze(bp)
  if (items.length > (sandbox ? SANDBOX_PARTS : MAX_PARTS)) errors.push('limit')
  if (stats.active > (sandbox ? 18 : MAX_JOINTS)) errors.push('nodes')
  if (!sandbox && stats.mass > MAX_MASS) errors.push('overweight')
  if (!sandbox && stats.cost > MAX_COST) errors.push('overbudget')
  if (
    items.some((p) => p.p.some((x) => Math.abs(x) > 8 || !Number.isFinite(x) || !Number.isInteger(x * 8))) ||
    stats.size.some((s) => s > 8)
  )
    errors.push('bounds')
  if (overlap) errors.push('overlap')
  if (islands(items, links).length > 1) errors.push(rejected ? 'mount' : 'disconnect')
  if (count('core') !== 1) errors.push('core')
  if (!count('battery')) errors.push('battery')
  if (!count('thrust')) {
    if (!(count('wheel') + count('track'))) errors.push('drive')
    if (!count('motor')) errors.push('motor')
  }
  return errors
}

export function vector(x: unknown, bound = 8): V {
  const v = array(x, 3, (n) => numberIn(n, -bound, bound))
  check(v.length === 3)
  return v as V
}
function readPart(x: unknown): PartInstance {
  object(x)
  const type = id(x.type)
  check(Object.hasOwn(parts, type))
  const p = vector(x.p),
    rot = vector(x.rot, 12)
  check(p.every((n) => Number.isInteger(n * 8)) && rot.every(Number.isInteger))
  const part: PartInstance = { id: id(x.id), type, p, rot }
  if (x.color !== undefined) part.color = paint(x.color)
  if (x.group !== undefined) part.group = numberIn(x.group, 1, 3, true)
  if (x.direction !== undefined) {
    check(x.direction === 1 || x.direction === -1)
    part.direction = x.direction
  }
  if (x.limit !== undefined) part.limit = numberIn(x.limit, 0.1, 1)
  if (x.finish !== undefined) {
    check(typeof x.finish === 'string' && finishes.includes(x.finish))
    part.finish = x.finish
  }
  if (x.decal !== undefined) {
    check(typeof x.decal === 'string' && decals.includes(x.decal))
    part.decal = x.decal
  }
  return part
}

/** External payloads can never set mass, wear, collider shape, economic
 * attributes or link strength. For incomplete designs, preserve the draft
 * and run validate() when the player asks to launch a match. */
export function parseBlueprint(x: unknown): RobotBlueprint {
  object(x)
  check(x.version === 1)
  const items = array(x.parts, SANDBOX_PARTS, readPart)
  check(new Set(items.map((p) => p.id)).size === items.length)
  const links = connections(items)
  if (x.connections !== undefined) {
    const actual = new Set(links.map((l) => l.id))
    const given = array(x.connections, 1024, (link) => {
      object(link)
      const key = [id(link.a), id(link.b)].sort().join('/')
      check(actual.has(key))
      return key
    })
    check(!given.length || (given.length === actual.size && new Set(given).size === given.length))
  }
  return {
    version: 1,
    id: id(x.id),
    name: label(x.name),
    color: paint(x.color),
    parts: items,
    connections: links,
  }
}
