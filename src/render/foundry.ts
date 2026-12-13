import * as T from 'three'
import {
  Forge,
  alloy,
  amber,
  black,
  copper,
  groove,
  H,
  iron,
  lamp,
  led,
  orange,
  PI,
  random,
  steel,
  TAU,
  white,
  zero,
  type Finish,
} from './fabrication'
import { luminaires } from './luminaires'
import { sides } from './machines'
import { paintTexture, scratches, type Materials } from './materials'
import type { Hazard, Q, V } from '../shared'

const themes = [
  { name: 'PIT 07', bg: 0x101823, light: 0xb6ddff, rim: 0xff6318, paint: '#ee611c', floor: '#535859' },
  { name: 'TEST LAB', bg: 0x1b2a37, light: 0xe6f6ff, rim: 0x50ecff, paint: '#73f1fa', floor: '#69727a' },
  { name: 'FOUNDRY', bg: 0x201d20, light: 0xffd3a1, rim: 0xff691c, paint: '#f9983b', floor: '#65635f' },
  { name: 'ZERO GRIP', bg: 0x4678a4, light: 0xd8faff, rim: 0x5edfff, paint: '#e8fbff', floor: '#7fa7bc' },
  { name: 'LUNAR LAB', bg: 0x11192e, light: 0xcbd7ff, rim: 0xa57cff, paint: '#bdc8fa', floor: '#646a7a' },
  { name: 'MAGNETIC CORE', bg: 0x151423, light: 0xaba8e9, rim: 0xed4379, paint: '#ff6089', floor: '#555361' },
  { name: 'WIND CHAMBER', bg: 0x113135, light: 0xc8f4eb, rim: 0x23e5b5, paint: '#76ecbd', floor: '#51706f' },
]
const hue = (idx: number): Finish => [themes[idx].rim, 0.28, 0.37, 1.42]
const bayMaterial: Finish = [0x30383f, 0.4, 0.54]
const deckColor: Finish = [0x777c82, 0.54, 0.45]
const red: Finish = [0xb32e14, 0.4, 0.42]

// Scope the art direction to one variant per family. Other variants share
// their original family palette, including the workshop and test floor.
const showcase = new Map([
  [
    1,
    {
      floor: '#53565a',
      paint: '#ffb43d',
      fog: 0.017,
      key: 0xffe2bb,
      rim: 0xff831f,
      rough: 0.63,
      metal: 0.32,
    },
  ],
  [
    6,
    {
      floor: '#86b7cf',
      paint: '#124466',
      fog: 0.014,
      key: 0xc3eaff,
      rim: 0x53cdff,
      rough: 0.37,
      metal: 0.14,
    },
  ],
  [
    11,
    {
      floor: '#85868c',
      paint: '#c5a1ff',
      fog: 0.008,
      key: 0xfffbf5,
      rim: 0x996aff,
      rough: 0.68,
      metal: 0.22,
    },
  ],
])

// Bake flat markings into the existing 26 m deck. No additional draw calls.
function markings(c: CanvasRenderingContext2D, arena: number) {
  c.save()
  const unit = 2048 / 26
  const stroke = (color: string, width: number, dash: number[] = []) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.setLineDash(dash)
    c.stroke()
  }
  if (arena === 1) {
    // Side discs and hammer footprints, aligned with the Steel Ring fixtures.
    for (const side of sides) {
      c.beginPath()
      c.arc(side * 10.5 * unit, 0, 1.63 * unit, 0, TAU)
      stroke('#181c21', 32)
      stroke('#ffb21c', 21, [21, 11])
      for (const end of sides) {
        c.beginPath()
        c.rect((side * 9 - 1) * unit, (end * 9 - 1.2) * unit, 2 * unit, 2.4 * unit)
        stroke('#19191c', 28)
        stroke('#ffae23', 18, [22, 10])
      }
    }
  } else if (arena === 6) {
    c.beginPath()
    c.ellipse(0, 0, 840, 620, 0, 0, TAU)
    stroke('#194e70', 18)
    stroke('#e1fbff', 9)
    c.beginPath()
    c.ellipse(0, 0, 807, 587, 0, 0, TAU)
    stroke('#164461', 5, [39, 19])
  } else if (arena === 11) {
    for (let i = 0; i < 4; i++) {
      c.rotate(H)
      c.beginPath()
      c.arc(0, 0, 560, 0.11, H - 0.11)
      stroke('#392965', 24)
      stroke('#b08aff', 14)
      stroke('#fafaff', 4)
      c.fillStyle = '#fafaff'
      for (let j = -6; j <= 6; j++) {
        c.save()
        c.rotate((j * PI) / 28)
        c.fillRect(-3, -597, 6, j % 3 ? 13 : 25)
        c.restore()
      }
      c.fillRect(-3, -753, 6, 331)
      c.fillRect(-27, -563, 54, 6)
    }
  }
  c.restore()
}

function deck(theme: number, arena: number) {
  const art = showcase.get(arena)
  const t = { ...themes[theme], ...art },
    rand = random(81777 + theme),
    ice = theme === 3
  return paintTexture(2048, 2048, (c) => {
    c.fillStyle = t.floor
    c.fillRect(0, 0, 2048, 2048)
    c.save()
    const count = theme === 0 ? 16 : 12,
      step = 2048 / count
    for (let i = 0; i < count; i++)
      for (let j = 0; j < count; j++) {
        const x = i * step,
          y = j * step
        c.fillStyle = 'rgba(0,0,0,' + rand() * 0.18 + ')'
        c.fillRect(x, y, step, step)
        c.strokeStyle = ice ? 'rgba(190,245,245,.34)' : '#24292b'
        c.lineWidth = 2
        c.strokeRect(x, y, step, step)
        c.strokeStyle = 'rgba(231,244,247,.21)'
        c.strokeRect(x + 2, y + 2, step - 6, step - 6)
        if (ice) {
          c.beginPath()
          c.moveTo(x, y)
          for (let k = 0; k < 9; k++) c.lineTo(x + rand() * step, y + (k * step) / 8)
          c.lineWidth = 0.75
          c.stroke()
        } else {
          c.fillStyle = '#24292b'
          for (const a of sides)
            for (const b of sides)
              c.fillRect(x + step * 0.5 + a * (step * 0.5 - 8), y + step * 0.5 + b * (step * 0.5 - 8), 3, 3)
        }
      }
    for (let i = 0; i < 1200; i++) {
      const x = rand() * 2048,
        y = rand() * 2048,
        r = rand() * 126 + 3
      const gr = c.createRadialGradient(x, y, r * 0.021, x, y, r)
      gr.addColorStop(0, i % 2 ? 'rgba(10,11,13,.16)' : 'rgba(247,248,246,.07)')
      gr.addColorStop(1, 'rgba(64,69,80,0)')
      c.fillStyle = gr
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    c.translate(1024, 1024)
    c.globalAlpha = art ? 0.94 : 0.78
    if (art) markings(c, arena)
    for (let k = 0; k < 4; k++) {
      c.rotate(H)
      c.fillStyle = t.paint
      c.fillRect(-920, -927, 1840, 5)
      c.fillRect(-920, -927, 460, 17)
      c.fillRect(460, -927, 460, 17)
      c.save()
      c.translate(-922, -978)
      c.transform(1, 0, -0.4, 1, 0, 0)
      for (let j = 0; j < 63; j++) c.fillRect(j * 29, 0, 12, 32)
      c.restore()
      c.fillStyle = art && ice ? '#113553' : '#e5ebed'
      c.textAlign = 'center'
      c.font = 'bold italic 46px Helvetica, sans-serif'
      const discSide = arena === 1 && k % 2 === 0
      if (!discSide) c.fillText(t.name + '   /   0' + (k + 1), 0, -845)
      if (arena !== 1) {
        c.fillRect(-675, -676, 120, 4)
        c.fillRect(-676, -675, 4, 120)
      }
      for (let j = -12; j <= 12; j++)
        if (!discSide || Math.abs(j) > 4) c.fillRect(j * 34, -787, j % 5 ? 2 : 5, j % 5 ? 12 : 23)
      if (theme === 1) {
        c.fillRect(-588, -640, 4, 1280)
        for (let j = -8; j <= 8; j++) c.fillRect(-608, j * 77, 34, 3)
      }
    }
    c.strokeStyle = t.paint
    const radius = theme ? 359 : 268
    for (const r of [radius - 31, radius, radius + 14]) {
      c.beginPath()
      c.lineWidth = r === radius ? 8 : 2
      c.setLineDash(r < radius ? [33, 16] : [])
      c.arc(0, 0, r, 0, TAU)
      c.stroke()
    }
    c.fillStyle = art && ice ? '#143752' : '#f9fbfb'
    c.font = 'italic 1000 88px Helvetica, sans-serif'
    c.fillText('OVERLOAD', 0, 30, radius * 1.58)
    for (let i = 0; i < 3; i++) {
      c.beginPath()
      c.moveTo(-70 + i * 53, -62)
      c.lineTo(-30 + i * 53, -138)
      c.lineTo(6 + i * 53, -138)
      c.lineTo(-34 + i * 53, -62)
      c.closePath()
      c.fillStyle = t.paint
      c.fill()
    }
    c.fillStyle = t.paint
    c.font = 'bold 25px monospace'
    c.fillText('B U I L D   /   F I G H T', 0, 85)
    c.restore()
    for (let j = 0; j < 96; j++) {
      c.strokeStyle = 'rgba(12,19,20,.068)'
      c.beginPath()
      c.lineWidth = rand() * 16 + 1
      c.arc(rand() * 2048, rand() * 2048, rand() * 317 + 24, rand() * TAU, rand() * TAU)
      c.stroke()
    }
    scratches(c, 2048, 2048, 4900)
    const img = c.getImageData(0, 0, 2048, 2048)
    for (let i = 0; i < img.data.length; i += 4) {
      const m = (rand() - 0.5) * 26
      for (let j = 0; j < 3; j++) img.data[i + j] += m
    }
    c.putImageData(img, 0, 0)
  })
}

// One repeating structural section per quarter of the arena. Each theme has
// actual architecture behind the retaining walls, not a recoloured skybox.
function perimeter(theme: number) {
  const f = new Forge(false),
    tint = hue(theme)
  const L = theme ? 14.6 : 5.8
  const sections = theme ? 7 : 5,
    span = (2 * L) / sections
  for (let i = 0; i < sections; i++)
    f.nest([(i - (sections - 1) / 2) * span, 0, -L], zero, (g) => {
      const s = span
      if (theme !== 4) g.box([0, 4, -2], [s, 11.5, 0.4], black)
      g.box([-s * 0.477, 3.8, 0], [0.21, 8.6, 0.4], iron)
      g.box([-s * 0.477, 5.2, 0.24], [0.33, 3.3, 0.17], steel, [-0.15, 0, 0])
      g.box([-s * 0.477, 2.43, 0.31], [0.19, 1.23, 0.12], theme === 2 ? orange : tint)
      g.box([0, 1, 0], [s, 1.92, 0.25], bayMaterial)
      g.box([0, 6.6, 0.11], [s, 0.41, 0.42], iron)
      g.box([0, 6.76, 0.32], [s, 0.057, 0.071], alloy)
      g.box([0, 5.92, 0.075], [s * 0.74, 0.075, 0.29], lamp)
      g.box([0, 1.91, 0.19], [s * 0.68, 0.07, 0.12], tint)
      if (theme === 0) g.decal([0, 1.14, 0.128], s * 0.7, 0.39, 2, zero)
      if (theme === 0 || theme === 1) {
        g.box([0, 3, -0.55], [s * 0.91, 4, 0.29], bayMaterial)
        for (let j = 0; j < 19; j++)
          g.box([0, 1.97 + j * 0.16, -0.34], [s * 0.85, 0.133, 0.16], j % 6 === 0 ? steel : iron)
        g.box([0, 2.73, -0.13], [s * 0.88, 0.095, 0.14], lamp)
        g.box([0, 4.6, -0.13], [s * 0.81, 0.058, 0.14], tint)
        g.box([0, 1.58, 0.355], [s * 0.94, 0.125, 0.63], steel)
        g.box([0, 0.7, 0.357], [s * 0.87, 1.43, 0.49], iron)
        for (let j = 0; j < 5; j++) {
          g.box([0, j * 0.229 + 0.329, 0.627], [s * 0.7, 0.196, 0.056], bayMaterial)
          g.box([0, j * 0.229 + 0.369, 0.659], [s * 0.29, 0.025, 0.025], alloy)
        }
        if (i % 3 === 0) {
          g.box([s * 0.26, 1.81, 0.38], [s * 0.28, 0.37, 0.23], black)
          g.box([s * 0.26, 1.81, 0.501], [s * 0.22, 0.25, 0.02], led)
        }
        if (theme === 0 && i === 2) {
          g.plate([0, 1.29, 1.26], [s * 1.08, 2.87, 0.186], black, 0.05)
          for (let j = 0; j < 8; j++) g.box([0, 0.15 + 0.297 * j, 1.376], [s, 0.26, 0.097], bayMaterial)
          for (const side of sides) {
            g.box([s * 0.512 * side, 1.12, 1.343], [0.148, 2.51, 0.22], iron)
            g.decal([s * 0.512 * side, 1.12, 1.455], 1.94, 0.13, 6, [0, 0, H])
          }
          g.decal([0, 1.12, 1.446], s * 0.682, 0.476, 0, zero)
          g.box([0, 2.353, 1.438], [s * 0.67, 0.056, 0.028], lamp)
          g.box([0, 0.12, 1.443], [s * 0.943, 0.087, 0.03], tint)
        } else if (theme === 0) {
          for (const j of sides) {
            g.cyl([s * 0.431 * j, 1.34, 0.849], 0.079, 2.61, j > 0 ? black : steel, zero, 10)
            g.cyl([s * 0.431 * j, 1.14, 0.849], 0.089, 0.187, orange, zero, 10)
            g.box([s * 0.4 * j, 0.29, 0.718], [0.08, 0.39, 0.041], tint)
          }
          g.box([0, 1.377, 0.659], [s * 0.676, 0.043, 0.031], i % 2 ? lamp : tint)
          g.decal([s * 0.24, 1.047, 0.668], 0.39, 0.139, i % 2 ? 4 : 6, zero)
          g.box([0, 1.66, 0.502], [s * 0.57, 0.065, 0.151], i % 2 ? steel : black)
        }
        g.cable(
          [
            [-s * 0.42, 4, 0.37],
            [-s * 0.19, 2.43, 0.67],
            [0, 2.27, 0.57],
            [s * 0.47, 3.72, 0.35],
          ],
          0.031,
          i % 2 ? orange : black,
        )
      } else if (theme === 2) {
        g.box([0, 4, -0.92], [s * 0.88, 4.9, 0.39], i % 3 === 1 ? black : [0xff4c04, 0.23, 0.71, 1.86])
        for (let k = 0; k < 13; k++)
          g.box(
            [0, 2.11 + k * 0.32, -0.56],
            [s * 0.91, 0.219, 0.37],
            i % 3 === 1 ? steel : black,
            [0.16, 0, 0],
          )
        for (const j of sides) {
          g.cyl([j * s * 0.327, 4, 0.174], 0.179, 4.23, iron, zero, 10)
          for (const y of [2.4, 3.1, 5.4]) g.cyl([j * s * 0.327, y, 0.174], 0.232, 0.112, copper, zero, 10)
        }
        g.box([0, 3.77, 0.086], [s * 0.72, 0.225, 0.38], iron, [0, 0, i % 2 ? 0.82 : -0.82])
        g.box([0, 4.92, 0.4], [s, 0.17, 0.9], iron)
        g.box([0, 5.4, 0.84], [s, 0.041, 0.041], orange)
        for (let j = -1; j <= 1; j++) g.box([j * s * 0.39, 5.19, 0.84], [0.041, 0.49, 0.041], orange)
      } else if (theme === 3) {
        g.plate([0, 3.33, -0.34], [s * 0.96, 4.67, 1.21], white, 0.34, [-0.16, 0, 0])
        for (let j = 0; j < 7; j++)
          g.box([0, 2.46 + j * 0.39, 0.516], [s * 0.69, 0.21, 0.15], j % 3 === 0 ? tint : alloy, [0, 0, 0.43])
        g.box([s * 0.38, 3.3, 0.43], [0.147, 3.73, 0.12], lamp, [-0.16, 0, 0])
      } else if (theme === 4) {
        g.box([0, 2.07, -1.09], [s * 0.98, 0.62, 1.29], white)
        g.box([0, 2.39, -0.43], [s * 0.94, 0.039, 0.08], tint)
        g.box([0, 5.85, -0.83], [s * 0.95, 1.24, 1.46], deckColor)
        g.box([s * 0.42, 4.1, 0], [0.231, 4.19, 0.43], white, [0.12, 0, 0])
      } else if (theme === 5) {
        g.cyl([0, 3.66, -0.84], 1.24, 4.45, groove, zero, 16)
        for (let j = 0; j < 15; j++)
          g.cyl([0, 1.74 + j * 0.27, -0.84], 1.36, 0.216, j % 4 ? copper : tint, zero, 16)
        for (const s of sides) g.plate([0, 3.65 + s * 1.97, -0.79], [3.21, 0.55, 3.46], iron, 0.51)
        g.box([0, 3.77, 0.62], [0.25, 3.43, 0.143], steel)
      } else {
        g.cyl([0, 3.83, -0.45], s * 0.48, 1.19, steel, [H, 0, 0], 24)
        g.cyl([0, 3.83, 0.15], s * 0.44, 0.059, black, [H, 0, 0], 24)
        for (let j = 0; j < 12; j++)
          g.nest([0, 3.83, 0.24], [0, 0, (j * TAU) / 12], (r) =>
            r.box([0, s * 0.26, 0], [s * 0.11, s * 0.33, 0.086], deckColor, [0, 0.38, 0.24]),
          )
        g.cyl([0, 3.83, 0.27], s * 0.116, 0.57, tint, [H, 0, 0], 16)
        for (let j = -7; j <= 7; j++) g.box([j * s * 0.061, 3.83, 0.54], [0.037, 3.8, 0.044], iron)
      }
      if (theme !== 4) {
        g.box([0, 8.1, 0.36], [s, 0.21, 2.36], iron)
        g.box([0, 8, 1.55], [s * 0.65, 0.17, 0.16], lamp)
      }
    })
  return f.finish()
}

function strip(f: Forge, size: V, tint: Finish) {
  const [w, h, d] = size
  f.plate(zero, [w, h * 0.982, d], iron, 0.045)
  f.box([0, h * 0.33, 0], [w + 0.01, 0.083, d + 0.01], tint)
  const n = Math.max(1, Math.floor(w / 2.4))
  for (let i = 0; i < n; i++) {
    const x = w * ((i + 0.5) / n - 0.5),
      width = (w / n) * 0.942
    f.plate([x, -0.075, 0], [width, h * 0.61, d + 0.072], bayMaterial, 0.086)
    for (const s of sides) {
      if (i % 3 === 0) f.decal([x, 0, s * (d * 0.5 + 0.037)], width * 0.73, 0.38, 0, [0, s < 0 ? PI : 0, 0])
      else if (i % 3 === 1)
        f.decal([x, 0, s * (d * 0.5 + 0.037)], width * 0.76, 0.16, 6, [0, s < 0 ? PI : 0, 0])
      else
        for (let j = -2; j <= 2; j++)
          f.box(
            [x + j * width * 0.133, -0.07, s * (d * 0.5 + 0.038)],
            [0.168, 0.55, 0.021],
            steel,
            [0, 0, -0.37],
          )
    }
  }
}

function object(hz: Hazard, theme: number) {
  const { kind, size } = hz,
    [w, h, d] = size,
    a = w / 2,
    b = h / 2,
    z = d / 2,
    f = new Forge(false),
    t = hue(theme)
  switch (kind) {
    case 'wall':
      if (w > d) strip(f, size, t)
      else f.nest(zero, [0, H, 0], (b) => strip(b, [d, h, w], t))
      break
    case 'ceiling':
      for (const s of sides) {
        f.box([s * a, -b, 0], [0.048, 0.044, d], t)
        f.box([0, -b, s * z], [w, 0.044, 0.048], t)
        for (let j = -4; j <= 4; j++) {
          f.box([s * a, -b, j * d * 0.113], [0.35, 0.033, 0.088], lamp)
          f.box([j * w * 0.113, -b, s * z], [0.088, 0.033, 0.35], lamp)
        }
      }
      break
    case 'wind':
      for (const s of sides) f.box([0, 0, s * z], [0.11, h, 0.065], led)
      for (let i = 0; i < 5; i++) f.box([0, h * (i * 0.21 - 0.42), 0], [0.11, 0.044, d], t)
      break
    case 'gravity':
    case 'goal':
      f.plate(zero, size, kind === 'goal' ? [0x14edc8, 0.17, 0.41, 0.67] : t, 0.16)
      f.decal([0, b + 0.009, 0], Math.min(3.4, w * 0.7), 0.74, 6)
      break
    case 'turntable':
    case 'disc':
    case 'magnet': {
      const magnet = kind === 'magnet',
        disc = kind === 'disc'
      f.cyl(zero, a, h * 0.79, iron, zero, 48)
      f.cyl([0, b * 0.72, 0], a * 0.94, h * 0.175, disc ? orange : magnet ? t : deckColor, zero, 48)
      f.cyl([0, b * 0.82, 0], a * 0.63, h * 0.14, black, zero, 36)
      f.cyl([0, b * 0.93, 0], a * 0.42, h * 0.061, magnet ? copper : alloy, zero, 20)
      if (disc)
        for (let i = 0; i < 3; i++)
          f.plate(zero, [w * 1.14, h * 0.97, 0.22], edgeSteel, 0.045, [0, (i * PI) / 3, 0])
      else
        for (let i = 0; i < 20; i++)
          f.nest(zero, [0, (i * TAU) / 20, 0], (g) => {
            g.box([0, b * 0.934, a * 0.78], [a * 0.119, 0.024, a * 0.24], i % 3 ? t : steel)
          })
      break
    }
    case 'press':
    case 'hammer':
    case 'pusher':
      f.plate(zero, size, iron, 0.19)
      f.plate([0, -b * 0.64, 0], [w * 1.006, h * 0.31, d * 1.006], orange, 0.19)
      for (const s of sides)
        f.decal([0, 0.02, s * (z + 0.004)], w * 0.77, h * 0.326, 6, [0, s > 0 ? 0 : PI, 0])
      if (kind !== 'pusher') {
        f.cyl([0, 2.25, 0], w * 0.157, 4.46, alloy)
        f.cyl([0, 4.25, 0], w * 0.214, 2.34, black)
        for (let i = 0; i < 4; i++) f.cyl([0, 3.26 + i * 0.16, 0], w * 0.23, 0.08, orange)
      }
      break
    case 'grip':
    case 'launch':
    case 'lift':
    case 'ramp':
    case 'conveyor':
    case 'ice':
      f.plate(zero, size, kind === 'ice' ? [0x91d1fc, 0.38, 0.12] : kind === 'grip' ? black : steel, 0.076)
      for (const s of sides) {
        f.box([s * a * 0.952, b, 0], [0.057, 0.017, d * 0.952], t)
        f.box([0, b, s * z * 0.952], [w * 0.952, 0.017, 0.057], t)
      }
      if (kind !== 'ice') {
        for (let i = 0; i < 14; i++)
          f.box([0, b + 0.004, (i / 13 - 0.5) * d * 0.855], [w * 0.898, 0.011, 0.065], iron)
        f.decal(
          [0, b + 0.017, 0],
          Math.min(w * 0.66, 2),
          Math.min(d * 0.432, 0.54),
          kind === 'launch' ? 11 : 6,
        )
      }
      break
    default:
      f.plate(zero, size, kind === 'scrap' ? steel : kind === 'cargo' ? orange : white, 0.079)
      for (const s of sides) {
        f.plate([0, h * 0.286 * s, 0], [w + 0.018, h * 0.084, d + 0.011], black, 0.038)
        f.decal(
          [0, 0, s * (z + 0.006)],
          w * 0.91,
          Math.min(w * 0.26, h * 0.31),
          kind === 'cargo' ? 12 : kind === 'dummy' ? 7 : 5,
          [0, s < 0 ? PI : 0, 0],
        )
      }
      if (kind === 'dummy' || kind === 'target')
        f.plate([0, b * 0.817, 0], [w + 0.023, 0.18, d + 0.03], red, 0.056)
  }
  return f.finish()
}
const edgeSteel: Finish = [0xcad1d1, 0.81, 0.29]

const quaternion = new T.Quaternion(),
  vec = new T.Vector3()
export function interpolate(
  object: T.Object3D,
  next: { p: V; q: Q },
  prev: { p: V; q: Q } | undefined,
  t: number,
) {
  object.position.fromArray(next.p)
  object.quaternion.fromArray(next.q)
  if (prev && t < 1) {
    object.position.lerp(vec.fromArray(prev.p), 1 - t)
    object.quaternion.slerp(quaternion.fromArray(prev.q), 1 - t)
  }
}
export function freeObjects(root: T.Object3D, shared: Materials) {
  const keep = new Set(Object.values(shared))
  const dispose = new Set<T.Material | T.BufferGeometry>()
  root.traverse((item) => {
    if ('geometry' in item) dispose.add(item.geometry as T.BufferGeometry)
    if ('material' in item)
      for (const m of [item.material as T.Material | T.Material[]].flat()) if (!keep.has(m)) dispose.add(m)
    if (item instanceof T.InstancedMesh) item.dispose()
    if (item instanceof T.DirectionalLight) item.shadow.dispose()
  })
  for (const entry of dispose) entry.dispose()
  root.clear()
}

export class Foundry {
  root = new T.Group()
  hazards = new Map<string, T.Mesh>()
  key: T.DirectionalLight
  grid?: T.GridHelper
  theme: number
  deck: T.MeshStandardMaterial
  dust: T.Points
  terrain = new T.Group()
  private stands: T.InstancedMesh
  private readonly subdued: boolean
  private fixtures: ReturnType<typeof luminaires>[]
  constructor(
    scene: T.Scene,
    private mats: Materials,
    arena: number,
  ) {
    this.theme = arena < 0 ? 0 : Math.ceil(arena / 5) + 1
    const art = showcase.get(arena)
    this.subdued = !!art
    scene.userData.reducedBloom = this.subdued
    const t = themes[this.theme],
      garage = !this.theme,
      scale = garage ? 6 : 20
    scene.background = new T.Color(t.bg)
    scene.fog = new T.FogExp2(t.bg, art?.fog ?? (garage ? 0.088 : this.theme === 4 ? 0.012 : 0.032))
    scene.add(this.root)
    this.root.add(this.terrain)
    const rim = new T.DirectionalLight(art?.rim ?? t.rim, art ? 1.65 : garage ? 3.2 : 2.14)
    rim.position.set(-6, 4, 6)
    this.key = new T.DirectionalLight(art?.key ?? 0xf9fbff, art ? 1.88 : garage ? 2.13 : 1.49)
    this.key.position.set(-scale * 0.79, scale * 1.21, -scale * 0.6)
    const c = this.key.shadow.camera,
      frustum = garage ? 4 : 16
    c.left = -frustum
    c.right = frustum
    c.top = frustum
    c.bottom = -frustum
    c.near = 0.5
    c.far = 65
    c.updateProjectionMatrix()
    this.key.shadow.normalBias = 0.016
    this.key.shadow.bias = -0.00018
    this.key.shadow.radius = 1.75
    this.root.add(rim, this.key, new T.HemisphereLight(t.light, 0x433129, garage ? 0.43 : 0.67))
    const fill = new T.DirectionalLight(0x99caff, 0.59)
    fill.position.set(7, 3, -2)
    this.root.add(fill)
    if (garage) {
      const work = new T.PointLight(0xff7733, 7.6, 8, 2)
      work.position.set(-2.4, 1.7, 2)
      const lift = new T.PointLight(0x66baff, 6.82, 7, 2)
      lift.position.set(2.4, 1.68, -1.84)
      this.root.add(work, lift)
    }
    if (this.theme === 4) {
      const globe = new T.Mesh(
        new T.SphereGeometry(12, 44, 32),
        new T.MeshStandardMaterial({
          color: 0x94acbe,
          roughness: 0.82,
          metalness: 0.08,
          normalMap: mats.normal,
          normalScale: new T.Vector2(1.7, 1.7),
        }),
      )
      globe.position.set(-10, 15, -51)
      this.root.add(globe)
    }
    const rand = random(726),
      pts = []
    for (let i = 0; i < (this.theme === 4 ? 1800 : 450); i++) {
      const r = this.theme === 4 ? 80 : scale,
        a = rand() * TAU
      pts.push(
        (this.theme === 4 ? 1 : rand()) * Math.cos(a) * r,
        rand() * r * 0.74,
        (this.theme === 4 ? 1 : rand()) * Math.sin(a) * r,
      )
    }
    const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    this.dust = new T.Points(
      g,
      new T.PointsMaterial({
        size: garage ? 0.014 : this.theme === 4 ? 0.19 : 0.042,
        color: this.theme === 4 ? 0xeafaff : t.rim,
        transparent: true,
        opacity: this.theme === 4 ? 0.78 : 0.31,
        depthWrite: false,
        blending: T.AdditiveBlending,
        fog: false,
      }),
    )
    this.root.add(this.dust)
    this.fixtures = [0, 1, 2, 3].map((i) => luminaires(this.theme, art?.rim ?? t.rim, mats, i, !!art))
    for (const lights of this.fixtures) this.terrain.add(lights.group)
    const stands = (this.stands = new T.InstancedMesh(perimeter(this.theme), mats.base, 4))
    for (let i = 0; i < 4; i++) stands.setMatrixAt(i, new T.Matrix4().makeRotationY(i * H))
    this.terrain.add(stands)
    this.deck = new T.MeshStandardMaterial({
      map: deck(this.theme, arena),
      normalMap: mats.normal,
      normalScale: new T.Vector2(0.39, 0.39),
      roughness: art?.rough ?? (this.theme === 3 ? 0.29 : 0.53),
      metalness: art?.metal ?? (this.theme === 3 ? 0.35 : 0.46),
      side: T.DoubleSide,
    })
    if (garage) {
      const ground = new T.Mesh(new T.PlaneGeometry(13, 13), this.deck)
      ground.rotation.x = -H
      ground.receiveShadow = true
      this.terrain.add(ground)
      const disc = new Forge(false)
      disc.cyl([0, 0.033, 0], 2.39, 0.066, black, zero, 80)
      disc.cyl([0, 0.074, 0], 2.34, 0.039, steel, zero, 80)
      disc.cyl([0, 0.091, 0], 2.23, 0.016, iron, zero, 80)
      for (let i = 0; i < 72; i++)
        disc.nest(zero, [0, (i * TAU) / 72, 0], (a) => {
          a.box([0, 0.098, 2.297], [0.168, 0.014, 0.044], i % 6 < 4 ? lamp : groove)
          a.box([0, 0.101, 2.139], [0.031, 0.014, i % 3 ? 0.08 : 0.147], i % 3 ? black : orange)
        })
      const turntable = new T.Mesh(disc.finish(), mats.base)
      turntable.receiveShadow = true
      this.terrain.add(turntable)
      this.grid = new T.GridHelper(8, 32, 0xff7733, 0x8196a4)
      this.grid.position.y = 0.115
      this.grid.material.transparent = true
      this.grid.material.opacity = 0.46
      this.grid.visible = false
      this.terrain.add(this.grid)
    }
  }
  quality(q: number) {
    const resolution = [512, 1024, 2048, 4096][q]
    this.key.castShadow = q > 0
    if (this.key.shadow.mapSize.x !== resolution) {
      this.key.shadow.map?.dispose()
      this.key.shadow.map = null
      this.key.shadow.mapSize.set(resolution, resolution)
    }
    this.dust.visible = q > 0
    for (const lights of this.fixtures) lights.haze.visible = q > (this.subdued ? 1 : 0)
  }
  cull(camera: T.Camera, focus: T.Vector3, garage: boolean) {
    const eye = camera.position
    const x = eye.x - this.terrain.position.x,
      z = eye.z - this.terrain.position.z
    const sides = [-z, -x, z, x]
    for (let i = 0; i < 4; i++) this.fixtures[i].group.visible = sides[i] < (garage ? 3.48 : 11.8)
    if (garage) {
      const m = new T.Matrix4()
      let visible = 0
      for (const [i, margin] of sides.entries()) {
        if (margin < 4.12) this.stands.setMatrixAt(visible++, m.makeRotationY(i * H))
      }
      if (this.stands.count !== visible || visible < 4) {
        this.stands.count = visible
        this.stands.instanceMatrix.needsUpdate = true
      }
    } else {
      const ray = new T.Ray(eye, vec.copy(focus).sub(eye).normalize())
      for (const mesh of this.hazards.values()) {
        if (!mesh.userData.obstruction) continue
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const bounds = mesh.geometry.boundingBox!.clone().translate(mesh.position)
        const intersection = ray.intersectBox(bounds, new T.Vector3())
        const near = bounds.distanceToPoint(eye) < 1.76
        mesh.visible = !near && (!intersection || intersection.distanceTo(eye) > eye.distanceTo(focus))
      }
    }
  }
  update(hazards: Hazard[], prev: Hazard[] | undefined, t: number, tick: number) {
    this.dust.rotation.y = tick * 0.000034
    for (let i = 0; i < hazards.length; i++) {
      const hz = hazards[i],
        [w, h, d] = hz.size
      let mesh = this.hazards.get(hz.id)
      if (!mesh) {
        if (hz.kind === 'floor' || (hz.kind === 'ice' && w === 26)) {
          const geo = new T.BoxGeometry(w, h, d)
          const { position, uv } = geo.attributes
          for (let j = 0; j < position.count; j++) {
            uv.setXY(j, (position.getX(j) + hz.p[0]) / 26 + 0.5, 0.5 - (position.getZ(j) + hz.p[2]) / 26)
          }
          mesh = new T.Mesh(geo, this.deck)
        } else {
          mesh = new T.Mesh(object(hz, this.theme), this.mats.base)
          mesh.userData.obstruction = ['press', 'hammer', 'post'].includes(hz.kind)
          mesh.castShadow = !['wind', 'ceiling', 'magnet', 'gravity', 'goal'].includes(hz.kind)
        }
        mesh.receiveShadow = true
        this.terrain.add(mesh)
        this.hazards.set(hz.id, mesh)
      }
      if (mesh.material !== this.deck) {
        mesh.material =
          hz.warn && tick % 30 < 18 ? this.mats.hot : !hz.active ? this.mats.worn : this.mats.base
      }
      const old = prev?.[i]
      interpolate(mesh, hz, old?.id === hz.id ? old : undefined, t)
    }
  }
  dispose() {
    this.root.removeFromParent()
    this.deck.map?.dispose()
    this.deck.dispose()
    freeObjects(this.root, this.mats)
  }
}
