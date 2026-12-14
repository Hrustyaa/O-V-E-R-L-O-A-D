import type { Stage } from '../render'
import type { Connection, V } from '../shared'

// Both panels sample the same area of the actual rendered mesh. The enlargement
// reuses the captured pixels rather than adding a camera or another WebGL pass.
export function captureInspection(stage: Stage, target: HTMLCanvasElement, contact?: V, mount?: Connection) {
  const source = stage.canvas
  const { width, height } = source
  const crop = Math.min(width, Math.max(width * 0.49, height * 0.82))
  const h = Math.min(height, Math.max(height * (contact ? 0.82 : 0.72), crop * 0.72))
  target.width = Math.min(1024, crop)
  target.height = Math.round((target.width * h) / crop)
  const ctx = target.getContext('2d')!
  const scale = target.width / crop
  const strip = contact ? h * 0.32 : 0
  const top = (height - h + strip) / 2,
    left = (width - crop) / 2
  ctx.scale(scale, scale)
  ctx.drawImage(source, left, top, crop, h - strip, 0, 0, crop, h - strip)
  const at = contact ?? mount?.p
  if (!at) return
  const projected = stage.project(at)
  if (!projected.visible) return
  const x = (projected.x * width) / source.clientWidth
  const y = (projected.y * height) / source.clientHeight
  const unit = crop / 360
  ctx.strokeStyle = '#e2f1fa'
  ctx.fillStyle = '#0b151ef2'
  ctx.lineWidth = 1.2 * unit
  ctx.font = '600 ' + 12 * unit + 'px "IBM Plex Mono",monospace'
  ctx.textBaseline = 'middle'
  if (contact) {
    const zoom = 2.5
    const sw = crop / zoom,
      sh = strip / zoom
    const sx = Math.max(0, Math.min(width - sw, x - sw / 2))
    const sy = Math.max(0, Math.min(height - sh, y - sh * 0.59))
    ctx.drawImage(source, sx, sy, sw, sh, 0, h - strip, crop, strip)
    ctx.fillRect(0, h - strip - 2 * unit, crop, 4 * unit)
    ctx.fillRect(0, h - 23 * unit, 45 * unit, 23 * unit)
    ctx.fillStyle = '#f3f7fa'
    ctx.fillText('×2.5', 7 * unit, h - 11 * unit)
  } else if (mount && mount.health < 1) {
    // A damaged connection without a recorded dent has only an anchor, not
    // a measured shape. Identify that actual mount without bending the shell.
    const px = x - left,
      py = y - top
    const label = mount.id
    const w = ctx.measureText(label).width + 18 * unit
    const tx = px < crop / 2 ? crop - w - 9 * unit : 9 * unit
    const ty = py < h / 2 ? h - 22 * unit : 22 * unit
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 3 * unit
    ctx.beginPath()
    ctx.moveTo(tx + w / 2, ty)
    ctx.lineTo(px, py)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(px, py, 5 * unit, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    ctx.fillRect(tx, ty - 11 * unit, w, 22 * unit)
    ctx.fillStyle = '#f3f7fa'
    ctx.fillText(label, tx + 9 * unit, ty)
  }
}
