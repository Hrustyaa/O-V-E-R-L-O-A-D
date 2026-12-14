import type { Input, ReplayFrame, V } from './shared'
// Translation-only local prediction for a short display horizon. Do not alter canonical recordings.
export class Prediction {
  pending = new Map<number, Input>()
  previous: V = [0, 0, 0]
  reset() {
    this.pending.clear()
    this.previous = [0, 0, 0]
  }
  send(seq: number, i: Input) {
    this.pending.set(seq, i)
    if (this.pending.size > 5) this.pending.delete(this.pending.keys().next().value!)
  }
  acknowledge(seq: number) {
    for (const key of this.pending.keys()) if (key <= seq) this.pending.delete(key)
  }
  project(f: ReplayFrame, index: number, since: number): ReplayFrame {
    const b = f.robots[index]
    if (!b || b.out || f.done || f.tick < 1) return f
    const duration = Math.min(0.068, 0.025 + Math.max(0, since) * 0.001)
    const drive = Array.from(this.pending.values()).at(-1)?.drive ?? 0
    const [x, y, z, w] = b.q
    const forward = [-2 * (x * z + w * y), 0, 2 * (x * x + y * y) - 1]
    const bump = f.events.some((e) => e.robot === index && e.kind !== 'landing' && e.impulse > 50)
    const correction = b.v.map((v, i) => {
      const predicted = bump
        ? 0
        : Math.max(-0.45, Math.min(0.45, v * duration + forward[i] * drive * 5 * duration * duration))
      return this.previous[i] * 0.32 + predicted * 0.68
    }) as V
    this.previous = correction
    const offset = (p: V) => p.map((v, i) => v + correction[i]) as V
    const robots = [...f.robots]
    robots[index] = {
      ...b,
      p: offset(b.p),
      com: offset(b.com),
      parts: b.parts.map((part) =>
        part.detached
          ? part
          : {
              ...part,
              p: offset(part.p),
              jaws: part.jaws?.map((j) => ({ ...j, p: offset(j.p) })) as typeof part.jaws,
            },
      ),
    }
    return { ...f, robots }
  }
}
