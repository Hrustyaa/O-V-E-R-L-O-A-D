import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const dir = process.env.OVERLOAD_SHOTS || '/tmp/overload-qa'
await mkdir(dir, { recursive: true })
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})
const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
const errors = []
async function test(n) {
  const clients = [],
    history = Array.from({ length: n }, () => new Map())
  for (let i = 0; i < n; i++) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
    clients.push(p)
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    p.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        const m = JSON.parse(String(payload))
        if (m.type === 'frame') history[i].set(m.frame.tick, m.frame)
      }),
    )
    await p.goto(base)
    await click(p, 'Режимы игры')
    if (await p.locator('button.locked').count())
      throw Error('Build the LAN profile with VITE_ONLINE=1 or use npm run dev')
    await click(p, 'Сетевая игра')
    if (!i) {
      if (n > 2) await p.locator('select').nth(1).selectOption('ffa')
      await p.locator('.pane.side select').nth(2).selectOption('30')
      if (n !== 3) await p.locator('input[type=checkbox]').uncheck()
      else await p.locator('input[type=checkbox]').check()
      await click(p, 'Создать')
    } else {
      const code = await clients[0].locator('strong').innerText()
      await p.locator('input[maxlength]').fill(code)
      await click(p, 'Подключиться')
    }
    await click(p, 'Готов')
    await p.getByRole('button', { name: 'Отменить готовность' }).waitFor()
  }
  const host = clients[0]
  await host.screenshot({ path: dir + '/lobby' + n + '.jpg' })
  await click(host, 'Начать матч')
  await Promise.all(
    clients.map(async (p) => {
      await p.locator('.clock').waitFor()
      await p.keyboard.down('w')
      await p.keyboard.down('Space')
    }),
  )
  await host.waitForTimeout(4300)
  await host.screenshot({ path: dir + '/online' + n + '.jpg' })
  await host.keyboard.press('Escape')
  const t0 = history[0].size
  await host.waitForTimeout(700)
  assert.ok(history[0].size > t0)
  await click(host, 'Продолжить')
  await Promise.all(
    clients.slice(n === 3 ? 0 : 1).map(async (p) => {
      if (!(await p.locator('.results').count())) {
        await p.keyboard.press('Escape')
        await click(p, 'Сдаться')
      }
    }),
  )
  await Promise.all(clients.map((p) => p.locator('.results').waitFor({ timeout: 36000 })))
  const final = history.map((h) => [...h.values()].at(-1))
  assert.ok(final.every((f) => f.done && f.winner === final[0].winner))
  const ticks = [...history[0].keys()].filter((t) => history.every((h) => h.has(t)))
  assert.ok(ticks.length >= 5)
  for (const tick of ticks)
    for (const h of history.slice(1)) assert.deepEqual(h.get(tick), history[0].get(tick))
  const events = [...history[0].values()].flatMap((f) => f.events)
  console.log({
    players: n,
    ticks: ticks.length,
    winner: final[0].winner,
    detach: events.filter((e) => e.kind === 'detach').map((e) => [e.robot, e.part]),
    peak: Math.max(...events.map((e) => e.impulse)),
  })
  await Promise.all(clients.map((p) => p.context().close()))
}
try {
  await test(2)
  await test(3)
  await test(4)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
