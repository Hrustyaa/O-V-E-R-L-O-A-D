import { ChevronDown, Navigation2 } from 'lucide-react'
import { useGame } from './Common'

// Project a world-space target marker. Use robot-relative bearing if outside the view.
export function Target({ index }: { index: number }) {
  const g = useGame(),
    me = g.frame.robots[g.focus],
    other = g.frame.robots[index]
  if (!other || index === g.focus || other.out || g.camera === 'free') return null
  const [x, y, z] = other.com,
    dx = x - me.com[0],
    dz = z - me.com[2]
  const distance = Math.hypot(dx, dz)
  const point = g.stage.project([x, y + 1, z])
  const [qx, qy, qz, qw] = me.q
  const yaw = Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy))
  const angle = Math.atan2(dx, -dz) + yaw
  const bp = g.config.robots[index]
  const range = distance.toFixed(1) + ' m'
  if (point.visible && point.x > 90 && point.x < innerWidth - 90 && point.y > 97 && distance > 3.5) {
    return (
      <div className="aim" style={{ left: point.x, top: point.y, borderColor: bp.color }}>
        {bp.name} · {range}
        <ChevronDown />
      </div>
    )
  }
  if (point.visible || distance < 2.8 || g.camera === 'tactical') return null
  return (
    <div
      className="bearing"
      style={{ left: 50 + Math.sin(angle) * 32 + '%', top: 50 - Math.cos(angle) * 28 + '%' }}
    >
      <Navigation2 size={22} style={{ transform: 'rotate(' + angle + 'rad)' }} />
      {range}
    </div>
  )
}
