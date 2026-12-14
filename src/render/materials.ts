import * as T from 'three'
import { random } from './fabrication'

export function paintTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function scratches(c: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const rand = random(859)
  for (let i = 0; i < amount; i++) {
    const x = rand() * w,
      y = rand() * h,
      s = rand() ** 4
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + (rand() - 0.5) * s * 133, y + (rand() - 0.5) * s * 164)
    c.lineWidth = 0.4 + rand() * 1.4
    c.strokeStyle = rand() < 0.5 ? 'rgba(5,10,12,.16)' : 'rgba(255,255,255,.28)'
    c.stroke()
  }
}

function materialAtlas() {
  return paintTexture(1024, 1024, (c) => {
    const rand = random(1756)
    c.fillStyle = '#dfdfdf'
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 300; i++) {
      const x = rand() * 1024,
        y = rand() * 768,
        r = rand() * 64 + 8
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgba(30,23,18,.25)')
      g.addColorStop(1, 'rgba(30,23,18,0)')
      c.fillStyle = g
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    for (let i = 0; i < 7500; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(20,24,28,.065)'
      c.fillRect(rand() * 1024, rand() * 768, rand() * 110, rand() * 2 + 0.4)
    }
    const labels = [
      'OVERLOAD',
      '⚡ 480 V',
      'CAUTION',
      '07',
      'FLUX',
      'DANGER',
      '///',
      'Δ 09',
      'DO NOT STEP',
      '01',
      'EXHAUST',
      'LIFT',
      'HEAVY',
      'X',
      'AIR',
      'PIT 01',
    ]
    labels.forEach((label, i) => {
      c.save()
      c.translate((i % 4) * 256, 768 + Math.floor(i / 4) * 64)
      const light = i === 1 || i === 2 || i === 5 || i === 6 || i === 8
      c.fillStyle = light ? '#fcae12' : i === 3 ? '#101114' : '#14191d'
      c.fillRect(0, 0, 256, 64)
      c.fillStyle = light ? '#14191d' : '#f6f7f6'
      if (i === 6) {
        c.beginPath()
        c.rect(0, 0, 256, 64)
        c.clip()
        c.transform(1, 0, -0.65, 1, 0, 0)
        for (let x = 0; x < 350; x += 60) c.fillRect(x, 0, 30, 64)
      } else {
        c.font = 'italic 1000 49px Helvetica, sans-serif'
        if (i === 3 || i === 9) {
          c.translate(128, 0)
          c.scale(2.7, 1)
          c.translate(-128, 0)
        }
        c.textAlign = 'center'
        c.fillText(label, 127, 49, 226)
        if (label.length < 5 && i !== 3 && i !== 9)
          for (let j = 0; j < 3; j++) c.fillRect(14, 12 + j * 16, 21, 9)
      }
      c.restore()
    })
    scratches(c, 1024, 1024, 5900)
    const data = c.getImageData(0, 0, 1024, 1024)
    for (let i = 0; i < data.data.length; i += 4) {
      const d = (rand() - 0.5) * 39
      for (let j = 0; j < 3; j++) data.data[i + j] += d
    }
    c.putImageData(data, 0, 0)
  })
}

export function brushedNormal() {
  const tex = paintTexture(256, 256, (c) => {
    const rand = random(333),
      data = c.createImageData(256, 256)
    const a = new Float32Array(65536)
    for (let i = 0; i < a.length; i++) a[i] = rand() * 21 + Math.sin((i >> 8) * 1.24) * 3 + rand() * 6
    for (let i = 0; i < a.length; i++) {
      data.data[i * 4] = 128 + a[i] - a[(i + 1) % 65536]
      data.data[i * 4 + 1] = 128 + a[i] - a[(i + 256) % 65536]
      data.data[i * 4 + 2] = 253
      data.data[i * 4 + 3] = 255
    }
    c.putImageData(data, 0, 0)
  })
  tex.colorSpace = T.NoColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}

function metalSurface(atlas: T.Texture, normal: T.Texture) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    map: atlas,
    metalness: 1,
    roughness: 1,
    normalMap: normal,
    normalScale: new T.Vector2(0.55, 0.55),
  })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 finish; varying vec3 vFinish;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFinish = finish;')
    shader.fragmentShader =
      'varying vec3 vFinish;\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n roughnessFactor = clamp(vFinish.y + (1.0 - texture2D(map, vMapUv).r) * .17, .12, 1.0);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\n metalnessFactor = vFinish.x; totalEmissiveRadiance += diffuseColor.rgb * vFinish.z;',
        )
  }
  return m
}

// Distinct tint and opacity keep the power train readable through the shell.
// Use lit surfaces for inner mechanisms so adjacent solids keep their facets.
function scan(color: number, opacity: number) {
  return new T.MeshLambertMaterial({
    color,
    emissive: color,
    vertexColors: true,
    emissiveIntensity: 0.29,
    transparent: true,
    opacity,
    depthWrite: false,
  })
}

export class Materials {
  atlas = materialAtlas()
  normal = brushedNormal()
  base = metalSurface(this.atlas, this.normal)
  selected = metalSurface(this.atlas, this.normal)
  hot = metalSurface(this.atlas, this.normal)
  worn = metalSurface(this.atlas, this.normal)
  glow = metalSurface(this.atlas, this.normal)
  outline = new T.LineBasicMaterial({
    color: 0x5ee9ff,
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
    toneMapped: false,
  })
  xray = new T.MeshBasicMaterial({ color: 0x7dccff, transparent: true, opacity: 0.065, depthWrite: false })
  xrayCore = scan(0x289cff, 0.72)
  xrayCell = scan(0x35ff83, 0.67)
  xrayDrive = scan(0xffb040, 0.32)
  xrayTool = scan(0x78b3ec, 0.3)
  xrayFault = scan(0xff592b, 0.39)
  xraySelection = scan(0xffce43, 0.55)
  ghost = new T.MeshBasicMaterial({ color: 0x52f3d3, transparent: true, opacity: 0.52, depthWrite: false })
  error = new T.MeshBasicMaterial({ color: 0xff3b19, transparent: true, opacity: 0.64, depthWrite: false })
  shadow = paintTexture(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 4, 64, 64, 64)
    grad.addColorStop(0, 'rgba(0,0,0,.95)')
    grad.addColorStop(0.5, 'rgba(0,0,0,.66)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = grad
    c.fillRect(0, 0, 128, 128)
  })
  constructor() {
    this.selected.emissive.setRGB(0.025, 0.38, 0.58)
    this.hot.emissive.setRGB(0.62, 0.049, 0.003)
    this.worn.color.setRGB(0.46, 0.35, 0.32)
    this.glow.emissive.setRGB(0.018, 0.32, 0.12)
  }
  dispose() {
    for (const v of Object.values(this)) v.dispose()
  }
}
