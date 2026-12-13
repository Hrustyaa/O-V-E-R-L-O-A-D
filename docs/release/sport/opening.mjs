// Lifecycle, accessibility, local time and camera checks on a real production build.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const url = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const out = process.env.OVERLOAD_SHOTS || 'release/sport/opening'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(11000)
  const btn = (name) => p.getByRole('button', { name, exact: true }).first()
  const click = (n) => btn(n).click()
  const snap = (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 96 })
  await p.goto(url + '?metrics')
  await p.locator('.menu.live .machine-sign').waitFor()
  await p.locator('.main-nav').evaluate((el) => {
    let node = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]
    while (node && !node.memoizedProps?.game) node = node.return
    const g = (window.game = node.memoizedProps.game)
    window.first = g.stage.gfx.getContext()
    window.audit = () => ({
      live: g.stage.showing,
      sim: !!g.sim,
      canvas: document.querySelectorAll('#scene').length,
      context: window.first === g.stage.gfx.getContext(),
      shadow: g.stage.gfx.shadowMap.autoUpdate,
      geometry: g.stage.stats().geometries,
      texture: g.stage.stats().textures,
      eye: g.stage.camera.position.toArray(),
    })
  })
  const audit = () => p.evaluate(() => window.audit())
  const start = await audit()
  assert.ok(!start.sim && start.live && !start.shadow && start.canvas === 1)
  await p.mouse.move(1220, 600, { steps: 18 })
  await p.waitForTimeout(720)
  assert.notDeepEqual((await audit()).eye, start.eye)
  await snap('hangar')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.locator('.menu:not(.live)').waitFor()
  assert.equal((await audit()).live, false)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.locator('.menu.live').waitFor()
  for (let i = 0; i < 4; i++) {
    await click('Гараж')
    await p.locator('.ovw-garage').waitFor()
    const g = await audit()
    assert.ok(!g.live && !g.sim && g.shadow && g.context)
    await p.keyboard.press('Escape')
    await p.locator('.menu.live').waitFor()
    const end = await audit()
    console.log('return', i, end.geometry, end.texture)
    assert.ok(end.context && end.live && !end.shadow && !end.sim)
    assert.equal(end.geometry, start.geometry)
    assert.equal(end.texture, start.texture)
  }
  await click('Режимы игры')
  await click('Открыть все детали')
  await click('Каждый за себя')
  await click('Старт')
  await p.locator('.countdown').waitFor()
  const zero = await p.evaluate(() => [
    window.game.tick,
    window.game.delay,
    window.game.frame.robots.map((x) => x.mass.toFixed(0)),
  ])
  assert.equal(zero[0], 0)
  assert.ok(zero[1] > 0 && zero[1] <= 1.55)
  const intro = await p.locator('.entry-line>div').allInnerTexts()
  assert.equal(intro.length, 4)
  intro.forEach((v, i) => assert.ok(v.includes(zero[2][i])))
  await p.waitForTimeout(260)
  await snap('ffa-entry')
  const battle = await audit()
  assert.ok(battle.sim && battle.context && battle.shadow && !battle.live)
  await p.keyboard.down('w')
  await p.waitForFunction(() => window.overloadStats.tick >= 8)
  await p.locator('.fight-word').waitFor()
  await snap('fight')
  await p.waitForFunction(() => window.overloadStats.tick >= 37)
  await p.keyboard.up('w')
  assert.ok(parseInt(await p.locator('.speed').innerText()) > 0)
  console.log('countdown', zero, 'roster', intro, 'speed', await p.locator('.speed').innerText())
  await p.keyboard.press('Escape')
  await click('Выйти')
  await p.locator('.menu.live').waitFor()
  assert.ok((await audit()).context)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
