import WebSocket from 'ws'
import { presets } from '../src/content'
import { strict as assert } from 'node:assert'
import type { ServerMessage, ClientMessage } from '../src/protocol'
import { idle } from '../src/shared'
const until = Number(
  setTimeout(() => {
    throw Error('Timeout')
  }, 16000),
)
async function peer() {
  const s = new WebSocket(process.env.OVERLOAD_WS || 'ws://127.0.0.1:8787')
  await new Promise<void>((ok) => s.once('open', ok))
  const all: ServerMessage[] = []
  s.on('message', (raw) => all.push(JSON.parse(raw.toString())))
  const send = (msg: ClientMessage) => s.send(JSON.stringify(msg))
  async function next<T extends ServerMessage['type']>(type: T) {
    while (true) {
      const index = all.findIndex((m) => m.type === type)
      if (index >= 0) return all.splice(index, 1)[0] as Extract<ServerMessage, { type: T }>
      await new Promise((r) => setTimeout(r, 25))
    }
  }
  return { s, send, next }
}
const a = await peer(),
  b = await peer()
a.send({
  type: 'join',
  version: 1,
  bp: presets[1],
  code: '',
  rules: { mode: 'duel', arena: 2, duration: 30, bots: false },
})
const { lobby } = await a.next('room')
b.send({ type: 'join', version: 1, bp: presets[2], code: lobby.code })
const { token } = await b.next('room')
a.send({ type: 'ready' })
b.send({ type: 'ready' })
await new Promise((r) => setTimeout(r, 100))
a.send({ type: 'start' })
const id = (await b.next('start')).config.id
a.s.send(JSON.stringify({ type: 'victory', winner: 0 }))
b.send({ type: 'input', seq: 1, input: { ...idle(), turn: 4 } })
assert.equal((await b.next('error')).reason, 'invalid')
const tick = (await b.next('frame')).frame.tick
b.s.close()
await new Promise((r) => setTimeout(r, 280))
const c = await peer()
c.send({ type: 'resume', version: 1, code: lobby.code, token })
assert.equal((await c.next('start')).config.id, id)
const frame = (await c.next('frame')).frame
assert(!frame.done && frame.tick > tick)
a.send({ type: 'surrender' })
let end = frame
while (!end.done) end = (await c.next('frame')).frame
assert.equal(end.winner, 1)
console.log('Reconnect OK', tick, frame.tick, 'winner', end.winner)
a.s.close()
c.s.close()
clearTimeout(until)
