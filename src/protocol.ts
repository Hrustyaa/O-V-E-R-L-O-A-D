import type { Input, MatchConfig, ReplayFrame, RobotBlueprint } from './shared'
export const protocol = 1
export type RoomRules = { mode: 'duel' | 'ffa'; arena: number; duration: number; bots: boolean }
export type ClientMessage =
  | { type: 'join'; version: number; code: string; bp: RobotBlueprint; rules?: RoomRules }
  | { type: 'resume'; version: number; code: string; token: string }
  | { type: 'input'; seq: number; input: Input }
  | { type: 'ready' | 'start' | 'surrender' | 'leave' }
export type Lobby = {
  code: string
  players: { name: string; ready: boolean; connected: boolean }[]
  rules: RoomRules
  index: number
}
export type ServerMessage =
  | { type: 'room'; lobby: Lobby; token: string }
  | { type: 'error'; reason: string }
  | { type: 'start'; config: MatchConfig; index: number }
  | { type: 'frame'; frame: ReplayFrame; ack: number }
