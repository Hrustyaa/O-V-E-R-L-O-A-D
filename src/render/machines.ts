import * as T from 'three'
import { parts } from '../content'
import type { PartInstance, V } from '../shared'
import {
  Forge,
  type Finish,
  alloy,
  amber,
  black,
  copper,
  edge,
  groove,
  H,
  iron,
  lamp,
  led,
  orange,
  PI,
  rubber,
  steel,
  TAU,
  white,
  zero,
} from './fabrication'

const across: V = [0, 0, H],
  face: V = [H, 0, 0],
  front: V = [0, PI, 0]
export const sides = [-1, 1]
const decalIndex: Record<string, number> = {
  '07': 3,
  '01': 9,
  X: 13,
  '///': 6,
  stripe: 6,
  overload: 0,
  danger: 5,
}
const roughness: Record<string, number> = { matte: 0.72, metal: 0.29, gloss: 0.19 }

function wheel(f: Forge, id: string, [w, h]: V, coat: Finish) {
  const r = h / 2,
    omni = id === 'omni',
    n = id === 'rubber' ? 22 : id === 'small' ? 14 : 18
  f.lathe(
    zero,
    [
      [r * 0.573, -w * 0.27],
      [r * 0.613, -w * 0.44],
      [r * 0.74, -w * 0.488],
      [r * 0.85, -w * 0.451],
      [r * 0.9, -w * 0.37],
      [r * 0.9, w * 0.37],
      [r * 0.85, w * 0.451],
      [r * 0.74, w * 0.488],
      [r * 0.613, w * 0.44],
      [r * 0.573, w * 0.27],
      [r * 0.573, -w * 0.27],
    ],
    rubber,
    across,
    n,
  )
  f.cyl(zero, r * 0.607, w - 0.137, groove, across, n)
  for (let i = 0; i < n; i++)
    f.nest(zero, [(i * TAU) / n, 0, 0], (b) => {
      if (omni) b.cyl([0, r * 0.89, 0], r * 0.125, w * 0.92, steel, [0, PI / 5, H], 8)
      else if (f.detail)
        for (const s of sides) {
          b.box([s * w * 0.23, r * 0.928, 0], [w * 0.51, r * 0.118, (r * 4.8) / n], rubber, [0, s * 0.29, 0])
          b.box([s * w * 0.46, r * 0.82, 0], [0.04, r * 0.14, (r * 3.5) / n], rubber)
        }
      else b.box([0, r * 0.925, 0], [w * 0.91, r * 0.13, (r * 4.3) / n], rubber)
    })
  for (const s of sides)
    f.nest([s * (w * 0.5 - 0.078), 0, 0], [0, 0, -s * H], (b) => {
      b.cyl(zero, r * 0.62, 0.032, iron, zero, n)
      b.cyl([0, 0.015, 0], r * 0.54, 0.026, coat, zero, n)
      b.cyl([0, 0.024, 0], r * 0.47, 0.026, black, zero, n)
      if (f.detail)
        for (let j = 0; j < 6; j++)
          b.nest(zero, [0, (j * TAU) / 6, 0], (a) => {
            a.box([0, 0.037, r * 0.31], [r * 0.115, 0.025, r * 0.4], steel, [0, 0.18, 0])
            a.cyl([0, 0.055, r * 0.32], r * 0.038, 0.018, edge, zero, 6)
          })
      b.cyl([0, 0.05, 0], r * 0.245, 0.045, alloy, zero, 10, 0.86)
      b.cyl([0, 0.078, 0], r * 0.146, 0.02, black, zero, 6)
      b.cyl([0, 0.09, 0], r * 0.09, 0.01, coat, zero, 6)
      if (f.detail) b.box([r * 0.5, 0.033, 0], [r * 0.09, 0.013, r * 0.11], white)
    })
}

function track(f: Forge, [w, h, d]: V, coat: Finish, id: string) {
  const r = h * 0.47,
    z = d * 0.5 - r,
    n = Math.max(2, Math.round(d / 0.47))
  f.plate(zero, [w * 0.82, h * 0.63, d * 0.84], black, 0.1)
  for (let i = 0; i < n; i++) {
    const t = z * ((i * 2) / (n - 1) - 1)
    f.cyl([0, 0, t], r * 0.8, w * 0.89, rubber, across, 14)
    f.cyl([0, 0, t], r * 0.62, w * 0.93, iron, across, 14)
    f.cyl([0, 0, t], r * 0.4, w * 0.95, coat, across, 9)
    f.cyl([0, 0, t], r * 0.23, w * 0.985, alloy, across, 6)
  }
  const tread = (g: Forge) => {
    g.box([0, r - 0.02, 0], [w * 0.96, 0.063, 0.137], id === 'track' ? rubber : iron)
    g.box([0, r + 0.012, 0], [w, 0.03, 0.039], steel)
  }
  for (const s of sides) {
    for (let t = -z; t < z; t += 0.145) f.nest([0, 0, t], [s < 0 ? PI : 0, 0, 0], tread)
    for (let j = 0; j < 7; j++) f.nest([0, 0, z * s], [(s * (j + 0.5) * PI) / 7, 0, 0], tread)
    f.box([s * w * 0.48, r * 0.72, 0], [0.025, r * 0.21, d * 0.82], coat)
  }
}

function rotor(f: Forge, id: string, [w, h, d]: V, coat: Finish) {
  const flat = id === 'horizontal',
    disc = id === 'saw'
  const r = (flat ? Math.min(w, d) : Math.min(h, d)) * 0.485,
    height = flat ? h : w
  if (id === 'drum') {
    f.cyl(zero, r * 0.81, w * 0.91, steel, across, 24)
    for (let i = 0; i < 6; i++)
      f.nest(zero, [(i * TAU) / 6, 0, 0], (b) => {
        for (const s of sides)
          b.box([s * w * 0.215, r * 0.85, 0], [w * 0.4, r * 0.19, r * 0.24], i % 2 ? alloy : iron, [
            0,
            s * 0.14,
            0,
          ])
        if (f.detail) for (let j = -2; j <= 2; j++) b.bolt([w * j * 0.153, r * 0.947, 0], 0.012)
      })
    f.cyl(zero, r * 0.6, w, coat, across, 16)
    f.cyl(zero, r * 0.34, w + 0.022, iron, across, 12)
    return
  }
  f.nest(zero, flat ? zero : across, (b) => {
    const n = disc ? 26 : 4
    b.cyl(zero, r * (disc ? 0.9 : 0.81), height * 0.51, disc ? alloy : steel, zero, 32)
    if (flat) {
      b.cyl(zero, r * 0.86, height * 0.33, edge, zero, 32, 0.97)
      b.cyl(zero, r * 0.78, height * 0.56, alloy, zero, 32, 0.91)
      b.cyl(zero, r * 0.64, height * 0.57, black, zero, 32)
      for (let i = 0; i < 8; i++)
        b.bolt(
          [Math.cos((TAU * i) / 8) * r * 0.695, height * 0.285, Math.sin((TAU * i) / 8) * r * 0.695],
          0.018,
        )
    }
    b.cyl(zero, r * (disc ? 0.58 : 0.46), height * 0.53, black, zero, 24)
    for (let i = 0; i < n; i++)
      b.nest(zero, [0, (i * TAU) / n, 0], (a) => {
        if (disc) a.box([r * 0.06, 0, r * 0.899], [r * 0.146, height * 0.56, r * 0.165], edge, [0, 0.5, 0])
        else {
          a.plate(
            [0, 0, r * 0.55],
            [r * 0.42, height * 0.77, r * 0.78],
            flat ? iron : coat,
            r * 0.085,
            [0, 0.13, 0],
          )
          a.plate([r * 0.105, 0, r * 0.821], [r * 0.42, height * 0.87, r * 0.25], iron, r * 0.032)
          a.box([r * 0.236, 0, r * 0.9], [r * 0.208, height * 0.89, r * 0.12], edge, [0, 0.21, 0])
          for (const s of sides) {
            a.bolt([s * r * 0.119, height * 0.395, r * 0.61], r * 0.036)
            a.box([s * r * 0.16, height * 0.386, r * 0.473], [r * 0.038, 0.007, r * 0.33], black)
          }
        }
      })
    b.cyl(zero, r * 0.325, height * 0.89, iron, zero, 16)
    b.cyl(zero, r * 0.24, height * 0.93, alloy, zero, 12)
    b.cyl(zero, r * 0.14, height, black, zero, 6)
    b.cyl([0, height * 0.5, 0], r * 0.078, 0.02, coat, zero, 6)
    if (f.detail)
      for (let i = 0; i < 6; i++)
        b.bolt(
          [Math.sin((i * TAU) / 6) * r * 0.226, height * 0.469, Math.cos((i * TAU) / 6) * r * 0.226],
          r * 0.022,
        )
  })
}

function armature(f: Forge, id: string, [w, h, d]: V, coat: Finish, jaw: number) {
  const a = w / 2,
    z = d * 0.5,
    hammer = id === 'hammer' || id === 'axe'
  if (jaw) {
    // In jaw space the origin is the actual rear hinge.
    f.cyl(zero, Math.min(a * 0.17, h * 0.44, d * 0.085), h, steel, zero, 12)
    f.cyl([0, h * 0.51, 0], a * 0.09, 0.04, coat, zero, 8)
    f.plate([0, 0, -z * 0.83], [a * 0.22, h * 0.78, d * 0.89], coat, 0.07)
    f.plate([-jaw * a * 0.13, 0, -d * 0.808], [a * 0.34, h * 0.91, d * 0.222], iron, 0.053, [
      0,
      jaw * 0.68,
      0,
    ])
    f.plate([-jaw * a * 0.13, h * 0.46, -d * 0.808], [a * 0.28, 0.024, d * 0.211], alloy, 0.027, [
      0,
      jaw * 0.68,
      0,
    ])
    f.bolt([-jaw * a * 0.13, h * 0.487, -d * 0.808], a * 0.041)
    f.decal([0, h * 0.394, -d * 0.45], d * 0.33, a * 0.155, 6, [-H, 0, H])
    f.cyl([jaw * a * 0.118, h * 0.243, -d * 0.46], h * 0.052, d * 0.581, steel, face, 10)
    f.cyl([jaw * a * 0.118, h * 0.243, -d * 0.31], h * 0.081, d * 0.241, black, face, 10)
    for (let j = 0; j < 3; j++)
      f.cyl([jaw * a * 0.118, h * 0.243, -d * (0.233 + j * 0.082)], h * 0.087, d * 0.023, alloy, face, 10)
    f.cable(
      [
        [0, 0.03, -d * 0.153],
        [jaw * a * 0.088, h * 0.275, -d * 0.178],
        [jaw * a * 0.149, h * 0.244, -d * 0.316],
      ],
      0.014,
      orange,
      8,
    )
    for (let i = 0; i < 5; i++)
      f.box([-jaw * a * 0.137, 0, -d * (0.37 + i * 0.09)], [a * 0.12, h * 0.58, 0.071], edge, [
        0,
        -jaw * 0.23,
        0,
      ])
    f.box([jaw * a * 0.108, 0, -d * 0.43], [0.016, h * 0.28, d * 0.47], black)
    if (id === 'arm') f.cyl([0, 0, -d * 0.42], a * 0.15, h * 0.92, alloy, zero, 10)
  } else if (hammer) {
    f.cyl([0, 0, z * 0.83], Math.min(h * 0.3, z * 0.152), w * 0.98, iron, across, 14)
    for (const s of sides) {
      f.plate([s * a * 0.24, 0, 0], [w * 0.19, h * 0.25, d * 0.9], coat, 0.032)
      f.cyl([s * a * 0.39, 0, z * 0.19], h * 0.061, z, alloy, face, 10)
      f.bolt([s * a * 0.24, h * 0.13, z * 0.82], w * 0.051)
    }
    f.plate([0, 0, -z * 0.7], [w * 0.84, h * 0.79, z * 0.557], iron, 0.05)
    if (id === 'hammer') {
      f.plate([0, -h * 0.35, -z * 0.7], [w, h * 0.24, z * 0.62], alloy, 0.05)
      f.box([0, 0.12 * h, -z * 0.7], [w * 0.89, h * 0.14, z * 0.56], orange)
    } else {
      f.plate([0, -h * 0.28, -z * 0.71], [w, h * 0.37, z * 0.55], alloy, 0.05, [0, 0, PI], 0.78)
      f.box([0, -h * 0.466, -z * 0.465], [w, 0.031, 0.062], edge)
    }
  } else if (id === 'ram' || id === 'piston') {
    f.cyl([0, 0, d * 0.075], Math.min(a, h / 2) * 0.77, d * 0.75, alloy, face, 16)
    for (let i = 0; i < 5; i++)
      f.cyl([0, 0, (0.015 + i * 0.084) * d], Math.min(a, h / 2) * 0.86, d * 0.049, iron, face, 16)
    f.plate([0, 0, -z * 0.806], [w, h, d * 0.193], coat, 0.053)
    f.plate([0, 0, -z * 0.92], [w * 0.95, h * 0.78, d * 0.111], steel, 0.03)
    f.decal([0, 0, -z * 0.978], w * 0.8, h * 0.33, 6, front)
  } else {
    f.cyl([0, 0, z * 0.82], Math.min(z * 0.18, h * 0.39), w, iron, across, 12)
    for (const s of sides) {
      f.plate([s * w * 0.34, 0, 0], [w * 0.175, h, d], coat, 0.043, zero, 0.88, true)
      f.box([s * w * 0.34, -h * 0.46, -z * 0.88], [w * 0.171, h * 0.088, d * 0.23], alloy)
    }
    if (id === 'flipper')
      f.plate([0, -0.09 * h, 0], [w * 0.73, h * 0.76, d * 0.97], steel, 0.063, zero, 0.81, true)
    f.plate([0, 0, z * 0.58], [w * 0.718, h * 0.54, d * 0.22], black, 0.03)
  }
}

function turbine(f: Forge, id: string, [w, h, d]: V, coat: Finish) {
  const axial = id === 'booster'
  const r = Math.min(w, axial ? h : d) * 0.48,
    l = (axial ? d : h) * 0.5
  f.nest(zero, axial ? [-H, 0, 0] : zero, (b) => {
    b.cyl(zero, r * 0.88, l * 1.41, iron, zero, 22)
    for (const s of sides) {
      b.cyl([0, s * l * 0.72, 0], r, l * 0.31, coat, zero, 22)
      b.cyl([0, s * l * 0.86, 0], r * 0.89, l * 0.17, steel, zero, 22)
      b.cyl([0, s * l * 0.94, 0], r * 0.82, l * 0.064, groove, zero, 22)
      b.cyl([0, s * l * 0.97, 0], r * 0.29, l * 0.08, alloy, zero, 12)
      for (let j = 0; j < 10; j++)
        b.nest([0, s * l * 0.975, 0], [0, (j * TAU) / 10, 0], (a) => {
          a.box([r * 0.04, 0, r * 0.54], [r * 0.29, 0.019, r * 0.54], s > 0 ? steel : black, [0, 0.3, 0.19])
        })
    }
    for (let i = 0; i < 8; i++)
      b.nest(zero, [0, (i * TAU) / 8, 0], (a) => a.box([0, 0, r * 0.89], [r * 0.173, l * 1.32, 0.03], alloy))
    if (id === 'vector') b.cyl(zero, r * 0.34, r * 2, steel, across)
    if (id !== 'fan')
      for (let i = 0; i < 3; i++) b.cyl([0, l * (i * 0.21 - 0.26), 0], r * 0.912, l * 0.087, led, zero, 20)
  })
}

function drive(f: Forge, id: string, [w, h, d]: V, coat: Finish) {
  const r = Math.min(w, d) * 0.45
  if (id === 'spring') {
    const coil: V[] = []
    for (let i = 0; i <= 60; i++)
      coil.push([r * 0.76 * Math.cos(i * 0.625), h * (i / 71 - 0.42), r * 0.76 * Math.sin(i * 0.625)])
    f.cable(coil, r * 0.097, orange, 90)
    f.cyl(zero, r * 0.38, h, steel)
    for (const s of sides) f.cyl([0, h * 0.44 * s, 0], r, h * 0.117, black)
  } else if (['motor', 'torque', 'speed', 'hinge'].includes(id)) {
    const r = Math.min(d, h) * 0.43
    f.cyl(zero, r, w * 0.79, iron, across)
    f.cyl(zero, r * 0.48, w, steel, across)
    for (const s of sides) f.cyl([w * 0.35 * s, 0, 0], r * 1.08, w * 0.102, coat, across)
    for (let i = 0; i < 14; i++)
      f.nest(zero, [(TAU * i) / 14, 0, 0], (g) => {
        g.box([0, r, 0], [w * 0.52, r * 0.141, r * 0.213], id === 'torque' ? copper : steel)
      })
    if (id !== 'hinge')
      for (const s of sides) {
        f.cyl([w * 0.466 * s, 0, 0], r * 0.319, 0.055, alloy, across, 8)
        f.cyl([w * 0.498 * s, 0, 0], r * 0.161, 0.021, groove, across, 6)
        if (id === 'torque')
          for (let k = 0; k < 8; k++)
            f.nest(zero, [(k * TAU) / 8, 0, 0], (b) =>
              b.box([w * 0.439 * s, r * 0.483, 0], [0.042, 0.032, 0.063], alloy),
            )
      }
    if (id !== 'hinge')
      f.cable(
        [
          [-w * 0.31, r * 0.79, 0],
          [0, r * 1.05, r * 0.43],
          [w * 0.32, r * 0.69, r * 0.62],
        ],
        0.015,
        orange,
      )
  } else {
    f.cyl(zero, r, h * 0.72, iron, zero, 18)
    for (const s of sides) f.cyl([0, h * 0.39 * s, 0], r * 1.014, h * 0.17, alloy, zero, 18)
    f.cyl([0, h * 0.436, 0], r * 0.74, h * 0.106, black)
    f.cyl([0, h * 0.45, 0], r * 0.51, h * 0.1, coat, zero, 8)
    for (let i = 0; i < 16; i++)
      f.nest(zero, [0, (TAU * i) / 16, 0], (b) =>
        b.box([0, 0, r], [r * 0.2, h * 0.59, r * 0.174], id === 'magnet' ? copper : steel),
      )
    if (id === 'magnet')
      for (let j = 0; j < 4; j++) f.cyl([0, h * (j * 0.16 - 0.24), 0], r * 1.03, h * 0.07, led, zero, 20)
  }
}

function fairing(f: Forge, p: PartInstance, [w, h, d]: V, coat: Finish) {
  const forward = p.p[2] < 0,
    a = w * 0.5,
    b = h * 0.5,
    z = d * 0.5
  const slope = forward ? (p.type === 'armor' ? 0.242 : p.type === 'panel' ? 0.48 : 0.72) : 0
  const angle = -Math.atan((h * slope) / d)
  f.plate(zero, [w * 0.985, h * 0.98, d * 0.985], iron, 0.111, zero, slope, true)
  f.nest([0, b * (0.979 - slope), 0], [angle, 0, 0], (g) => {
    const depth = d / Math.cos(angle)
    g.plate([0, -0.001, 0], [w * 0.936, 0.022, depth * 0.965], groove, 0.095, zero, 0, true)
    g.plate([0, 0.017, 0], [w * 0.64, 0.034, depth * 0.934], coat, 0.088, zero, 0, true)
    for (const s of sides) {
      g.plate([s * a * 0.865, 0.013, 0], [w * 0.093, 0.046, depth * 0.89], coat, 0.035)
      g.box([s * a * 0.577, 0.035, 0], [0.029, 0.007, depth * 0.75], white)
      g.box([s * a * 0.516, 0.035, 0], [0.014, 0.006, depth * 0.75], black)
      for (let j = -3; j <= 3; j++)
        g.box([s * a * 0.722, 0.011, j * depth * 0.108], [w * 0.064, 0.016, 0.036], steel, [0.19, 0, 0])
      for (const t of sides) g.bolt([s * a * 0.839, 0.038, t * depth * 0.328], 0.018)
      g.cable(
        [
          [s * a * 0.816, 0.022, 0.1],
          [s * a * 0.778, 0.068, 0.018],
          [s * a * 0.799, 0.047, -0.131],
        ],
        0.014,
        black,
        7,
      )
    }
    if (p.type === 'armor')
      for (const s of sides) {
        g.plate([s * a * 0.696, 0.054, 0], [0.136, 0.079, depth * 0.827], iron, 0.032)
        g.decal([s * a * 0.696, 0.095, 0], [0.364, 0.29][Number(!forward)], 0.086, 6, [-H, 0, H])
      }
    if (p.type === 'panel')
      for (const s of sides) g.box([s * a * 0.672, 0.052, 0], [0.022, 0.012, d * 0.78], led)
    if (p.decal || forward) {
      g.decal(
        [0, 0.038, 0],
        w * 0.342,
        depth * 0.598,
        decalIndex[p.decal ?? (coat[0] === '#ff5817' ? '07' : coat[0] === '#ebba29' ? '01' : 'X')] ?? 3,
        [H, PI, 0],
      )
      if (!p.decal)
        for (const s of sides) g.box([s * a * 0.405, 0.037, 0], [0.053, 0.006, depth * 0.484], steel)
    } else {
      g.plate([0, 0.031, 0], [w * 0.4, 0.021, d * 0.81], black, 0.061)
      for (const s of sides) {
        for (let j = 0; j < 7; j++)
          g.box(
            [s * w * 0.093, 0.056, (j - 3) * d * 0.082],
            [w * 0.158, 0.027, d * 0.044],
            steel,
            [0.37, 0, 0],
          )
        g.box([w * 0.312 * s, 0, z * 0.987], [w * 0.139, 0.043, 0.028], amber)
        g.plate([w * 0.391 * s, -h * 0.386, z * 0.983], [w * 0.11, 0.111, 0.04], groove, 0.016)
        g.box([w * 0.391 * s, -h * 0.386, z * 1.015], [w * 0.081, 0.053, 0.02], amber)
      }
      g.decal([0, 0.072, z * 0.712], w * 0.235, 0.087, 0)
    }
  })
}
function shell(f: Forge, id: string, cat: string, [w, h, d]: V, coat: Finish, decal: string | undefined) {
  const a = w / 2,
    b = h / 2,
    z = d / 2,
    r = Math.min(0.083, a * 0.43, z * 0.43),
    core = cat === 'core'
  const stripe = decalIndex[decal ?? '']
  if (id === 'wedge') {
    f.plate(zero, [w, h, d], coat, r, zero, 0.89, true)
    f.plate([0, -b * 0.91, -z * 0.93], [w * 0.99, h * 0.09, d * 0.14], edge, 0.03)
    f.nest([0, b * 0.126, 0], [Math.atan((-h * 0.89) / d), 0, 0], (a) => {
      const len = Math.hypot(h * 0.89, d)
      for (const s of sides) {
        a.box([w * s * 0.375, 0.006, 0], [0.043, 0.014, len * 0.76], white)
        for (const t of sides) a.bolt([w * s * 0.31, 0.006, len * 0.31 * t])
      }
      a.decal([0, 0.009, 0], w * 0.42, len * 0.32, stripe ?? 0, [H, PI, 0])
    })
    return
  }
  if (id === 'brace' || id === 'beam') {
    const L = Math.max(w, d),
      width = Math.min(w, d)
    f.nest(zero, [0, w > d ? 0 : H, 0], (a) => {
      a.plate(zero, [L * 0.977, h * 0.955, width * 0.4], iron, 0.024, zero, 0, true)
      for (const s of sides) {
        a.plate([0, b * 0.78 * s, 0], [L, h * 0.22, width], coat, 0.032, zero, 0, true)
        a.plate([L * 0.427 * s, 0, 0], [L * 0.123, h * 0.92, width * 0.93], steel, 0.021)
        a.bolt([L * 0.427 * s, b * 0.92, 0])
      }
      if (id === 'beam') {
        for (const s of sides) {
          a.plate([s * L * 0.34, 0, -width * 0.37], [L * 0.25, h * 0.52, width * 0.31], black, 0.044)
          a.plate([s * L * 0.34, 0.012, -width * 0.452], [L * 0.19, h * 0.28, width * 0.16], iron, 0.024)
          for (let j = -1; j <= 1; j++)
            a.box([s * L * 0.34 + j * 0.069, 0.019, -width * 0.539], [0.048, 0.061, 0.01], lamp)
          a.decal([s * L * 0.362, b * 0.78, -width * 0.506], L * 0.18, h * 0.145, 6, front)
          a.cyl([s * L * 0.247, -h * 0.19, -width * 0.27], 0.052, h * 0.46, alloy, zero, 12)
        }
        for (let j = -4; j <= 4; j++)
          a.box([j * 0.061, 0, -width * 0.265], [0.035, h * 0.67, 0.057], steel, [0, 0, 0.23])
      }
      if (id === 'brace')
        for (let j = 0; j < 5; j++)
          a.box([(j - 2) * L * 0.15, 0, 0], [0.035, h * 0.98, width * 0.81], steel, [
            0,
            0,
            j % 2 ? 0.62 : -0.62,
          ])
    })
    return
  }
  if (id === 'bumper') {
    f.plate(zero, [w * 0.995, h * 0.8, d * 0.66], steel, 0.03, zero, 0, true)
    for (let j = 0; j < 7; j++) {
      const x = ((j - 3) * w) / 7
      f.plate([x, 0, 0], [w * 0.126, h, d], rubber, 0.024, zero, 0, true)
      for (const s of sides) {
        f.box([x, 0.14 * h, s * z], [w * 0.071, 0.027, 0.012], steel)
        f.bolt([x, -0.24 * h, s * z], 0.021, [s * H, 0, 0])
      }
    }
    if (decal) {
      for (const s of sides) {
        f.plate([0, 0, s * (z + 0.017)], [w * 0.441, h * 0.511, 0.051], steel, 0.021)
        f.decal([0, 0, s * (z + 0.044)], w * 0.398, h * 0.412, stripe ?? 2, [0, s < 0 ? PI : 0, 0])
        for (const t of sides) {
          f.box([w * 0.317 * t, 0, s * (z + 0.013)], [0.091, h, 0.042], coat)
          f.box([w * 0.389 * t, 0, s * (z + 0.012)], [0.032, h, 0.036], alloy)
        }
      }
    }
    return
  }
  if (['heavy', 'block', 'light'].includes(id)) {
    for (const s of sides)
      for (let j = -2; j <= 2; j++) {
        f.box(
          [s * a * 0.997, 0.007, d * j * 0.116],
          [0.02, h * 0.424, d * 0.071],
          id === 'heavy' ? coat : steel,
          [0.32, 0, 0],
        )
        if (id !== 'light') f.box([w * j * 0.119, 0.044, s * z * 0.979], [0.031, h * 0.37, 0.032], black)
      }
    for (const s of sides)
      f.decal([0, -0.063, s * z * 0.998], 0.224, 0.059, stripe ?? (id === 'heavy' ? 12 : 4), [
        0,
        s < 0 ? PI : 0,
        0,
      ])
  }
  const pack = cat === 'battery',
    cool = id === 'cooler'
  const base = pack || cool || core ? black : id === 'weight' ? steel : cat === 'frame' ? iron : coat
  f.plate([0, -b * 0.105, 0], [w * 0.985, h * 0.84, d * 0.985], base, r, zero, 0, true)
  f.plate([0, b * 0.67, 0], [w * 0.956, h * 0.117, d * 0.956], groove, r, zero, 0, true)
  f.plate([0, b * 0.832, 0], [w * 0.983, h * 0.148, d * 0.981], coat, r, zero, 0, true)
  for (const s of sides) {
    f.box([0, -b * 0.55, z * 0.491 * s * 2], [w * 0.8, h * 0.043, 0.008], black)
    if (id === 'armored') {
      f.plate([0, b * 0.67, z * 0.921 * s], [w * 0.92, 0.091, 0.057], steel, 0.025)
      f.plate([a * 0.921 * s, -0.024, 0], [0.07, h * 0.584, d * 0.89], iron, 0.026)
    }
    if (core) {
      f.box([0, 0, z * 0.988 * s], [w * 0.68, h * 0.355, 0.022], groove)
      for (let j = -2; j <= 2; j++)
        f.box([w * j * 0.11, 0, z * 0.996 * s], [w * 0.084, h * 0.102, 0.024], s < 0 ? lamp : amber)
      f.box([a * 0.989 * s, 0, 0], [0.02, h * 0.48, d * 0.73], iron)
      for (let j = -2; j <= 2; j++)
        f.box([a * 0.996 * s, 0, d * j * 0.123], [0.02, h * 0.33, d * 0.065], groove, [0.29, 0, 0])
    } else if (pack) {
      f.box([a * 0.992 * s, 0, 0], [0.012, h * 0.55, d * 0.69], black)
      f.box([a * 1.001 * s, 0, 0], [0.009, h * 0.17, d * 0.42], led)
    }
    for (const t of sides) {
      const x = (a - r) * s * 0.89,
        z0 = (z - r) * t * 0.88
      f.bolt([x, b * 0.98, z0], Math.min(0.019, r * 0.43))
      if ((cat === 'armor' || cat === 'frame') && h >= 0.25 && f.detail)
        f.bolt([x, 0.034, z * 0.991 * t], 0.014, [t * H, 0, 0])
    }
  }
  if (pack) {
    for (const s of sides) {
      f.box([a * 0.69 * s, 0, 0], [w * 0.098, h * 0.975, d * 0.997], iron)
      f.cyl([a * 0.47 * s, b * 0.987, z * 0.44], r * 0.52, 0.046, s > 0 ? copper : steel)
    }
    const cells = id === 'pack' ? 6 : id === 'cell' ? 3 : 4
    for (const s of sides)
      for (let i = 0; i < cells; i++) {
        const x = w * 0.56 * ((i + 0.5) / cells - 0.5)
        f.cyl([x, 0, s * z * 0.9], (w * 0.257) / cells, h * 0.75, id === 'power' ? copper : steel, zero, 10)
        f.box([x, b * 0.236, s * z * 0.993], [(w * 0.37) / cells, 0.022, 0.011], id === 'power' ? amber : led)
      }
    f.cable(
      [
        [-a * 0.47, b * 0.995, z * 0.44],
        [-a * 0.29, b + 0.022, z * 0.66],
        [a * 0.23, b + 0.019, z * 0.59],
        [a * 0.47, b * 0.99, z * 0.44],
      ],
      0.012,
      orange,
    )
    f.decal([0, b * 0.992, -z * 0.14], w * 0.55, d * 0.24, stripe ?? 1)
  } else if (cool || core) {
    f.plate([0, b * 0.976, 0], [w * 0.65, 0.027, d * 0.62], black, 0.032)
    if (cool) {
      for (let i = -5; i <= 5; i++)
        f.box([i * w * 0.054, b * 0.992 + 0.017, 0], [w * 0.026, 0.024, d * 0.54], steel)
    } else {
      f.plate([0, b * 0.979 + 0.013, 0], [w * 0.59, 0.024, d * 0.5], steel, 0.028)
      f.decal([0, b * 0.981 + 0.027, 0], w * 0.54, d * 0.35, stripe ?? 3)
      for (const s of sides) f.box([a * 0.71 * s, b * 0.975, 0], [w * 0.048, 0.009, d * 0.53], led)
    }
  } else if (cat === 'armor') {
    for (const s of sides) {
      f.box([a * 0.64 * s, b * 0.981, 0], [w * 0.046, 0.004, d * 0.54], white)
      f.box([a * 0.55 * s, b * 0.981, 0], [w * 0.023, 0.004, d * 0.54], black)
      if (w > 0.45) f.box([0, 0, z * 0.986 * s], [w * 0.38, h * 0.19, 0.01], iron)
    }
    f.decal([0, b * 0.986, 0], w * 0.43, Math.min(d * 0.46, w * 0.155), stripe ?? (id === 'roof' ? 3 : 0))
    if (h >= 0.25 && w >= 0.5) f.decal([0, 0, -z * 0.997], w * 0.36, h * 0.144, 6, front)
  } else {
    f.plate([0, b * 0.963, 0], [w * 0.66, 0.019, d * 0.64], iron, 0.027)
    for (let i = -2; i <= 2; i++) {
      f.box([0, b * 0.975 + 0.009, i * d * 0.11], [w * 0.54, 0.016, d * 0.07], groove)
      f.box([0, b * 0.975 + 0.017, i * d * 0.11], [w * 0.53, 0.009, d * 0.028], steel, [0.15, 0, 0])
    }
  }
  if (stripe !== undefined && !pack && !core && cat !== 'armor')
    f.decal([0, b * 0.98 + 0.027, 0], w * 0.64, d * 0.31, stripe)
  if ((cat === 'frame' || cat === 'armor') && f.detail && w > 0.4 && d > 0.4) {
    // Dabs along the lap joint form a small weld bead, embedded in the side.
    for (let i = -7; i <= 7; i++)
      f.box(
        [w * 0.036 * i, -b * 0.495, z * 0.983],
        [w * 0.034, 0.014, 0.016],
        i % 2 === 0 ? alloy : steel,
        [0, 0, 0.28],
      )
  }
}

export function machinePart(p: PartInstance, color: string, detail: boolean, jaw = 0) {
  const { type: id } = p,
    { cat, size } = parts[id]
  const paint: Finish = [
    p.color || color,
    p.finish === 'metal' ? 0.74 : 0.32,
    roughness[p.finish ?? ''] ?? 0.37,
  ]
  const f = new Forge(detail)
  switch (cat) {
    case 'armor':
      if (['armor', 'panel', 'plate'].includes(id)) fairing(f, p, size, paint)
      else shell(f, id, cat, size, paint, p.decal)
      break
    case 'wheel':
      wheel(f, id, size, paint)
      break
    case 'track':
      track(f, size, paint, id)
      break
    case 'rotor':
      rotor(f, id, size, paint)
      break
    case 'weapon':
      armature(f, id, size, paint, jaw)
      break
    case 'thrust':
      turbine(f, id, size, paint)
      break
    case 'motor':
    case 'joint':
    case 'special':
      if (id === 'piston') armature(f, id, size, paint, jaw)
      else if (id === 'weight' || id === 'cooler') shell(f, id, cat, size, paint, p.decal)
      else drive(f, id, size, paint)
      break
    default:
      shell(f, id, cat, size, paint, p.decal)
  }
  if (
    p.decal &&
    decalIndex[p.decal] != null &&
    !jaw &&
    ['wheel', 'track', 'rotor', 'weapon', 'joint', 'thrust', 'motor'].includes(cat)
  ) {
    const [w, h, d] = size
    if (cat === 'wheel' || cat === 'track')
      for (const s of sides)
        f.decal(
          [w * 0.5 * s + (cat === 'wheel' ? 0.019 : 0.004) * s, 0, 0],
          h * 0.165,
          h * 0.066,
          decalIndex[p.decal],
          [0, s * H, 0],
        )
    else if (id === 'horizontal' || id === 'turret')
      f.decal([0, h * 0.5 + 0.012, 0], w * 0.12, w * 0.045, decalIndex[p.decal])
    else if (id === 'drum' || id === 'vertical' || id === 'saw')
      f.decal([w * 0.5 + 0.013, 0, 0], h * 0.18, h * 0.057, decalIndex[p.decal], [0, H, 0])
    else if (id === 'hammer' || id === 'axe')
      f.decal([0, h * 0.407, -d * 0.35], w * 0.51, d * 0.113, decalIndex[p.decal])
    else if (cat === 'motor') f.decal([w * 0.506, 0, 0], d * 0.35, d * 0.115, decalIndex[p.decal], [0, H, 0])
  }
  const geo = f.finish()
  // Fit the authored envelope to the catalogue. Leave 1 cm for surface details,
  // apply no offset or normalisation to the two independent gripper pivots.
  if (!jaw) {
    geo.computeBoundingBox()
    const { min, max } = geo.boundingBox!
    const shrink = (i: number) =>
      Math.min(
        1,
        (size[i] * 0.5 + 0.01) / Math.max(Math.abs(min.getComponent(i)), Math.abs(max.getComponent(i))),
      )
    geo.scale(shrink(0), shrink(1), shrink(2))
  }
  return geo
}

// Stator, hoses and bearings mount on the frame side of a moving part.
// Their transform follows the parent, never the spin of the moving body.
export function bearing(p: PartInstance, color: string) {
  const {
      size: [w, h, d],
    } = parts[p.type],
    rear = d / 2
  const f = new Forge(),
    coat: Finish = [p.color ?? color, 0.34, 0.4]
  if (p.type === 'horizontal') {
    f.cyl([0, h * 0.67, 0], 0.131, 0.089, iron, zero, 16)
    f.plate([0, h * 0.86, rear * 0.54], [0.264, 0.123, rear * 1.36], black, 0.066)
    f.plate([0, h * 1.069, rear * 0.548], [0.231, 0.043, rear * 1.31], steel, 0.053)
    f.cyl([0, h * 1.172, 0], 0.084, 0.031, alloy, zero, 10)
    f.cyl([0, h * 1.212, 0], 0.041, 0.03, groove, zero, 6)
    for (const s of sides) {
      f.plate([s * 0.136, h * 0.862, rear * 0.67], [0.069, 0.124, rear * 0.77], coat, 0.03, [0, s * 0.126, 0])
      f.cyl([s * 0.156, h * 0.83, rear * 0.28], 0.025, 0.349, alloy, face, 10)
      f.cable(
        [
          [s * 0.107, 0.24, 0.026],
          [s * 0.121, 0.301, 0.261],
          [s * 0.204, 0.298, rear * 0.792],
          [s * 0.246, 0.171, rear * 0.99],
        ],
        0.017,
        s > 0 ? orange : rubber,
        11,
      )
      f.bolt([s * 0.077, h * 1.152, rear * 0.74], 0.021)
      f.bolt([s * 0.077, h * 1.152, rear * 0.36], 0.015)
    }
    f.decal([0, h * 1.159, rear * 0.51], 0.189, 0.077, 6)
  } else {
    for (const s of sides) {
      const x = s * (w * 0.5 + 0.052)
      f.plate([x, 0, rear * 0.43], [0.073, h * 0.47, rear * 1.48], steel, 0.039)
      f.plate([x, 0.04, rear * 0.56], [0.091, h * 0.286, rear * 1.144], coat, 0.024)
      f.cyl([x, 0, 0], h * 0.191, 0.149, iron, across, 14)
      f.cyl([x, 0, 0], h * 0.12, 0.187, alloy, across, 10)
      f.cyl([x, 0, 0], h * 0.063, 0.211, groove, across, 6)
      f.bolt([x, h * 0.238, rear * 0.77], 0.021)
    }
  }
  return f.finish()
}
