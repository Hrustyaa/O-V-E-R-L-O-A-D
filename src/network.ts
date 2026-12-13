import { Prediction } from './prediction'
import type { Input, MatchConfig, ReplayFrame, RobotBlueprint } from './shared'
import { protocol, type ClientMessage, type ServerMessage, type RoomRules, type Lobby } from './protocol'
export function defaultServer() {
  return (
    import.meta.env.VITE_SERVER_URL ||
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + (location.hostname || '127.0.0.1') + ':8787'
  )
}
export class Link {
  socket?: WebSocket
  token = ''
  code = ''
  seq = 0
  prediction = new Prediction()
  attempts = 0
  closed = false
  timer = 0
  url = ''
  onRoom?: (l: Lobby) => void
  onStatus?: (status: string) => void
  onStart?: (c: MatchConfig, i: number) => void
  onFrame?: (f: ReplayFrame) => void
  send(m: ClientMessage) {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(m))
  }
  input(input: Input) {
    this.prediction.send(++this.seq, input)
    this.send({ type: 'input', seq: this.seq, input })
  }
  join(url: string, bp: RobotBlueprint, code: string, rules?: RoomRules) {
    this.url = url
    this.closed = false
    this.token = ''
    this.code = code
    this.open({ type: 'join', bp, code, rules, version: protocol })
  }
  private open(msg: ClientMessage) {
    this.onStatus?.(this.token ? 'reconnect' : 'connecting')
    let s: WebSocket
    try {
      s = this.socket = new WebSocket(this.url)
    } catch {
      this.onStatus?.('offline')
      return
    }
    s.onopen = () => this.send(msg)
    s.onmessage = (e) => {
      if (this.closed) return
      const m = JSON.parse(e.data) as ServerMessage
      if (m.type === 'error') {
        this.onStatus?.(m.reason)
        return
      }
      this.attempts = 0
      if (m.type === 'room') {
        this.code = m.lobby.code
        this.token = m.token
        this.onRoom?.(m.lobby)
        this.onStatus?.('')
      }
      if (m.type === 'start') this.onStart?.(m.config, m.index)
      if (m.type === 'frame') {
        this.prediction.acknowledge(m.ack)
        this.onFrame?.(m.frame)
      }
    }
    s.onclose = () => {
      if (this.closed || this.socket !== s) return
      if (!this.token || ++this.attempts > 12) {
        this.onStatus?.('offline')
        return
      }
      this.onStatus?.('reconnect')
      this.timer = window.setTimeout(
        () => this.open({ type: 'resume', code: this.code, token: this.token, version: protocol }),
        1000,
      )
    }
  }
  close() {
    this.prediction.reset()
    this.closed = true
    clearTimeout(this.timer)
    this.send({ type: 'leave' })
    this.socket?.close()
    this.socket = undefined
    this.onFrame = undefined
  }
}
