import type { Rotation, Vector } from '@dimforge/rapier3d-compat'

export type V = Vector
export type Q = Rotation
export const v = (x = 0, y = 0, z = 0): V => ({ x, y, z })
export const X = v(1),
  Y = v(0, 1),
  Z = v(0, 0, 1),
  F = v(0, 0, -1)
export const add = (a: V, b: V) => v(a.x + b.x, a.y + b.y, a.z + b.z)
export const mul = (a: V, s: number) => v(a.x * s, a.y * s, a.z * s)
export const sub = (a: V, b: V) => v(a.x - b.x, a.y - b.y, a.z - b.z)
export const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: V, b: V) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
export const length = (a: V) => Math.sqrt(dot(a, a))
export const unit = (a: V) => mul(a, 1 / Math.max(1e-8, length(a)))
export const clamp = (n: number, l = 0, h = 1) => Math.min(h, Math.max(l, n))
export const bound = (n: number, r = 1) => clamp(n, -r, r)
export const angle = (axis: V, a: number): Q => ({ ...mul(axis, Math.sin(a / 2)), w: Math.cos(a / 2) })
export const inv = (q: Q): Q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })
export const rot = (q: Q, a: V): V => {
  const t = cross(q, a)
  return add(a, mul(add(mul(t, q.w), cross(q, t)), 2))
}
export const compose = (a: Q, b: Q): Q => ({
  ...add(add(mul(a, b.w), mul(b, a.w)), cross(a, b)),
  w: a.w * b.w - dot(a, b),
})
export const dt = 1 / 60
export const finite = (a: V) => Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)
export const circle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const seeded = (seed: number) => () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
export const tuple = (p: V): [number, number, number] => [p.x, p.y, p.z]
export const quat = (q: Q): [number, number, number, number] => [q.x, q.y, q.z, q.w]
export const quarter = ([x, y, z]: number[]) =>
  compose(angle(X, (x * Math.PI) / 2), compose(angle(Y, (y * Math.PI) / 2), angle(Z, (z * Math.PI) / 2)))
export const side = (x: number) => (x < 0 ? -1 : 1)
