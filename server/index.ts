import { WebSocketServer, WebSocket } from 'ws'
import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { Simulation, initPhysics } from '../src/sim'
import { presets } from '../src/content'
import { parseBlueprint, validate } from '../src/workshop/graph'
import { idle, type Input, type MatchConfig, type RobotBlueprint, type ReplayFrame } from '../src/shared'
import { protocol, type ServerMessage, type ClientMessage, type RoomRules } from '../src/protocol'
interface Player {
  socket?: WebSocket
  bp: RobotBlueprint
  token: string
  ready: boolean
  input: Input
  seq: number
  last: number
  lost: number
}
interface Room {
  code: string
  rules: RoomRules
  players: Player[]
  config?: MatchConfig
  sim?: Simulation
  until: number
  next: number
  pending: ReplayFrame['events']
  tick: number
  result?: ReplayFrame
}
const rooms = new Map<string, Room>()
const send = (s: WebSocket | undefined, m: ServerMessage) => {
  if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify(m))
}
function lobby(room: Room) {
  const players = room.players.map((p) => ({ name: p.bp.name, ready: p.ready, connected: !!p.socket }))
  room.players.forEach(({ socket, token }, index) =>
    send(socket, { type: 'room', token, lobby: { code: room.code, rules: room.rules, players, index } }),
  )
}
function readInput(input: Input) {
  const state = idle()
  for (const key of ['primary', 'secondary', 'third', 'brake', 'boost', 'manual'] as const)
    state[key] = input[key] === true
  for (const key of ['drive', 'turn', 'lift', 'pitch', 'roll'] as const) {
    if (!Number.isFinite(input[key]) || Math.abs(input[key]) > 1) throw Error('input')
    state[key] = input[key]
  }
  return state
}
function roomRules(r?: RoomRules): RoomRules {
  if (
    !r ||
    !['duel', 'ffa'].includes(r.mode) ||
    !Number.isInteger(r.arena) ||
    r.arena < 1 ||
    r.arena > 24 ||
    ![30, 60, 90, 120, 180, 240].includes(r.duration)
  )
    throw Error('rules')
  return { arena: r.arena, mode: r.mode, duration: r.duration, bots: !!r.bots }
}
function slots(r: Room) {
  return r.rules.mode === 'duel' ? 2 : 4
}
function start(room: Room) {
  const robots = room.players.map((p) => p.bp)
  while (robots.length < slots(room)) robots.push(presets[(robots.length + 1) % presets.length])
  const config: MatchConfig = {
    id: randomUUID(),
    mode: room.rules.mode,
    arena: room.rules.arena,
    duration: room.rules.duration,
    seed: randomInt(1e6),
    difficulty: 1,
    robots,
  }
  room.sim = new Simulation(config)
  room.config = config
  room.next = performance.now() + 1600
  room.players.forEach((p, index) => send(p.socket, { type: 'start', config, index }))
}
function connect(socket: WebSocket) {
  let room: Room | undefined,
    me: Player | undefined,
    window = 0,
    count = 0
  function reject(reason: string) {
    send(socket, { type: 'error', reason })
  }
  function leave(permanent = false) {
    if (!room || !me || me.socket !== socket) return
    me.socket = undefined
    me.input = idle()
    me.lost = performance.now() - (permanent ? 30000 : 0)
    if (permanent && room.sim && !room.result) room.sim.surrender(room.players.indexOf(me))
    if (permanent && !room.config) room.players.splice(room.players.indexOf(me), 1)
    lobby(room)
    me = undefined
    room = undefined
  }
  socket.on('close', () => leave())
  socket.on('error', () => leave())
  socket.on('message', (raw) => {
    try {
      const t = performance.now()
      if (t - window >= 1000) {
        count = 0
        window = t
      }
      if (++count > 110) return socket.close(1008)
      const m = JSON.parse(raw.toString()) as ClientMessage
      if (!me || !room) {
        if ((m.type !== 'join' && m.type !== 'resume') || m.version !== protocol) return reject('version')
        room = rooms.get(m.code)
        if (m.type === 'resume') {
          const player = room?.players.find((p) => p.token === m.token)
          if (!room || !player || player.socket || t - player.lost > 20000) return reject('expired')
          me = player
          me.socket = socket
          me.seq = -1
          lobby(room)
          if (room.config)
            send(socket, { type: 'start', index: room.players.indexOf(me), config: room.config })
          if (room.result) send(socket, { type: 'frame', ack: 0, frame: room.result })
          return
        }
        const bp = parseBlueprint(m.bp)
        if (validate(bp).length) return reject('blueprint')
        if (!m.code) {
          if (rooms.size >= 48) return reject('full')
          const code = randomBytes(3).toString('hex').toUpperCase()
          room = {
            code,
            rules: roomRules(m.rules),
            players: [],
            until: t + 600000,
            next: 0,
            pending: [],
            tick: 0,
          }
          rooms.set(code, room)
        }
        if (!room) return reject('room')
        if (room.config || room.players.length >= slots(room)) return reject('full')
        me = {
          socket,
          bp,
          token: randomBytes(18).toString('hex'),
          seq: -1,
          ready: false,
          input: idle(),
          last: t,
          lost: 0,
        }
        room.players.push(me)
        lobby(room)
        return
      }
      if (m.type === 'leave') {
        leave(true)
        return
      }
      if (room.result) return
      if (room.sim) {
        if (m.type === 'surrender') room.sim.surrender(room.players.indexOf(me))
        if (m.type === 'input' && Number.isSafeInteger(m.seq) && m.seq > me.seq) {
          me.input = readInput(m.input)
          me.seq = m.seq
          me.last = t
        }
        return
      }
      if (m.type === 'ready') {
        me.ready = !me.ready
        lobby(room)
      }
      if (m.type === 'start' && me === room.players[0]) {
        if (
          room.players.some((p) => !p.ready || !p.socket) ||
          (!room.rules.bots && room.players.length !== slots(room))
        )
          return reject('ready')
        start(room)
      }
    } catch {
      reject('invalid')
    }
  })
}
function stepRooms() {
  const t = performance.now()
  for (const [code, r] of rooms) {
    if (!r.config && r.players.some((p) => !p.socket && t - p.lost > 20000)) {
      r.players = r.players.filter((p) => p.socket || t - p.lost <= 20000)
      lobby(r)
    }
    if (!r.players.length || t > r.until) {
      r.sim?.dispose()
      rooms.delete(code)
      r.players.forEach((p) => p.socket?.close(1000))
      continue
    }
    if (!r.sim || r.result) continue
    for (let n = 0; n < 5 && t >= r.next; n++) {
      r.next += 1000 / 60
      const inputs = r.players.map((p) =>
        !p.socket && t - p.lost > 20000 ? undefined : t - p.last > 300 ? idle() : p.input,
      )
      r.sim.step(inputs)
      const frame = r.sim.frame()
      r.pending.push(...frame.events)
      if (++r.tick % 3 !== 0 && !frame.done) continue
      frame.events = r.pending
      r.pending = []
      for (const p of r.players)
        if (p.socket && (p.socket.bufferedAmount < 400000 || frame.done))
          send(p.socket, { type: 'frame', frame, ack: p.seq })
      if (frame.done) {
        r.result = frame
        r.until = t + 30000
        r.sim.dispose()
        r.sim = undefined
        break
      }
    }
  }
}
await initPhysics()
const wss = new WebSocketServer({
  port: Number(process.env.PORT || 8787),
  maxPayload: 128 * 1024,
  perMessageDeflate: { threshold: 2048 },
})
wss.on('connection', connect)
wss.on('listening', () => console.log('OVERLOAD WS', wss.address()))
setInterval(stepRooms, 8)
