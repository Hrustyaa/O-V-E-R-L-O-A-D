import type { Game } from './engine'
function summary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
  return { n: values.length, mean, p95: sorted[Math.ceil(values.length * 0.95) - 1] ?? 0 }
}
// Only counters are exposed. QA drives the same input path as normal play.
export function diagnostics(g: Game) {
  if (!new URLSearchParams(location.search).has('metrics')) return
  Object.defineProperty(window, 'overloadStats', {
    get: () => {
      const frame = summary(g.perfs),
        r = g.frame?.robots[g.player]
      return {
        frame,
        gpu: summary(g.stage.gpu?.samples ?? []),
        roster: g.config?.robots.map((b) => b.name),
        fps: frame.mean ? 1000 / frame.mean : 0,
        step: summary(g.physics),
        physics: g.sim?.stats,
        renderer: g.stage.stats(),
        tick: g.tick,
        gripping: g.sim?.robots[g.player]?.nodes.some((n) => !!n.grip),
        dents: r?.parts.reduce((n, p) => n + p.dents.length, 0),
        detached: r?.parts.filter((p) => p.detached).length,
        impulse: g.latestHit?.impulse,
        impactTick: g.latestHit?.tick,
        mode: g.mode,
        heap: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize,
      }
    },
  })
}
