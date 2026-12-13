// A worker update can finish while a match or a workshop transaction is in progress.
// Only replace a stale document at the title screen, never on first installation.
export async function watchRelease() {
  const sw = navigator.serviceWorker
  const version = document.querySelector<HTMLMetaElement>('meta[name="overload-build"]')?.content
  if (!sw || !version) return
  const previous = sw.controller
  let pending = false
  let reloading = false
  function refreshAtMenu() {
    if (
      !pending ||
      document.hidden ||
      !document.querySelector('.main-nav') ||
      document.querySelector('#root > .pause')
    )
      return
    pending = false
    reloading = true
    observer.disconnect()
    location.reload()
  }
  const observer = new MutationObserver(refreshAtMenu)
  sw.addEventListener('message', (event) => {
    if (event.source !== sw.controller || event.data?.type !== 'overload-version') return
    if (reloading || event.data.version === version) return
    pending = true
    observer.observe(document.getElementById('root')!, { childList: true })
    refreshAtMenu()
  })
  sw.addEventListener('controllerchange', () => sw.controller?.postMessage('overload-version'))

  const reg = await sw.register('./sw.js', { updateViaCache: 'none' })
  const check = () => {
    if (document.hidden) return
    if (pending) return refreshAtMenu()
    if (navigator.onLine && !reg.installing) void reg.update().catch(() => {})
  }
  // The browser may have activated a worker before the game finished booting.
  sw.controller?.postMessage('overload-version')
  if (previous) check()
  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) check()
  })
}
