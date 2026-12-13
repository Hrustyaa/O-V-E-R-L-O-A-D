import type { PartDefinition } from '../shared'

const hues: Record<string, string> = {
  armor: '#8093ab',
  core: '#f76929',
  battery: '#ffc83a',
  frame: '#a9b2b6',
  wheel: '#b5c7cb',
  motor: '#f3782a',
  thrust: '#aed9f5',
  special: '#b9c7d0',
}
const options: Record<string, string> = {
  heavy: '#ef621c',
  armored: '#8093ab',
  plate: '#f26728',
  torque: '#dc5138',
  speed: '#94c7e7',
  vector: '#fe7631',
  rubber: '#fe8537',
  crawler: '#7794b0',
  power: '#f7892a',
}
export const swatch = (d: PartDefinition) => options[d.id] ?? hues[d.cat] ?? '#f57228'
