export function check(condition: unknown, code = 'invalid'): asserts condition {
  if (!condition) throw new Error(code)
}
export function object(input: unknown): asserts input is Record<string, unknown> {
  check(typeof input === 'object' && input !== null && !Array.isArray(input))
}
export function array<T>(value: unknown, limit: number, read: (item: unknown) => T) {
  check(Array.isArray(value) && value.length <= limit)
  return value.map(read)
}
export function numberIn(x: unknown, min: number, max: number, integer = false) {
  check(
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max && (!integer || Number.isInteger(x)),
  )
  return x
}
export function count(x: unknown, max = 1e9) {
  return numberIn(x, 0, max, true)
}
export function label(x: unknown, limit = 48) {
  check(typeof x === 'string' && x.trim() && x.length <= limit && !/[\0-\x1F]/.test(x))
  return x
}
export function id(x: unknown) {
  const s = label(x, 80)
  check(/^[A-Za-z0-9_.:-]+$/.test(s) && !(s in Object.prototype))
  return s
}
export function paint(x: unknown) {
  check(typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x))
  return x
}
