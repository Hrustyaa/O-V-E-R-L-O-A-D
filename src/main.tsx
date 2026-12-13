import { presets } from './content'
import { diagnostics } from './diagnostics'
import { createRoot } from 'react-dom/client'
import { loadOptions } from './input'
import { initProfile } from './workshop/profile'
import './style.css'
const root = document.getElementById('root')!
const progress = document.querySelector('progress')!
function failed(error: unknown) {
  console.error(error)
  root.innerHTML =
    '<div id="splash"><h2>OVERLOAD</h2>Проверьте поддержку WebGL 2 и перезапустите игру. / WebGL 2 required. <button onclick="location.reload()">Перезапуск / Reload</button></div>'
}
async function boot() {
  const step = () => progress.value++
  const options = loadOptions()
  document.documentElement.lang = options.lang
  const [{ Game }, { App }] = await Promise.all([
    import('./engine').then((m) => {
      step()
      return m
    }),
    import('./App').then((m) => {
      step()
      return m
    }),
    initProfile().then(step),
    import('./sim').then(async ({ initPhysics, Simulation }) => {
      await initPhysics()
      // First WASM solver step can cost several frames. Do it behind the
      // splash in an isolated world, with no player state, recorder or mixer.
      const probe = new Simulation({
        id: 'boot',
        mode: 'duel',
        robots: structuredClone([presets[1], presets[3]]),
        arena: 1,
        duration: 30,
        seed: 1,
        difficulty: 1,
      })
      try {
        probe.step()
        probe.step()
      } finally {
        probe.dispose()
      }
      step()
    }),
    document.fonts.ready.then(step),
  ])
  const game = new Game(document.querySelector('#scene')!, options)
  diagnostics(game)
  game.onError = failed
  createRoot(root).render(<App game={game} />)
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        const offer = () => {
          if (reg.waiting && navigator.serviceWorker.controller)
            window.dispatchEvent(new CustomEvent('cacheReady', { detail: reg.waiting }))
        }
        reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer))
        setTimeout(offer, 1500)
      })
      .catch((e) => console.warn('Offline cache unavailable', e))
  }
}
boot().catch(failed)
