import { nativeFlows } from '~~/shared/portal'

export default defineNuxtPlugin(async () => {
  const auth = useAuthStore()
  // Public flow pages can start their Authentik executor immediately. The
  // account shell and the root redirect still need a session bootstrap.
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  if (path === '/' || path.startsWith('/account')) void auth.fetchSession()
  const registerServiceWorker = () => {
    if (!('serviceWorker' in navigator)) return
    // Scope is matched against the client document, not the assets it requests.
    const scope = Object.hasOwn(nativeFlows, path)
      ? path
      : path.match(/^\/(?:login|account|register|recover)(?=\/|$)/)?.[0]
    if (!scope) return
    navigator.serviceWorker.register('/h11/sw.js', { scope, updateViaCache: 'none' }).catch(() => {})
  }
  if ('requestIdleCallback' in window)
    window.requestIdleCallback(registerServiceWorker, { timeout: 3000 })
  else window.setTimeout(registerServiceWorker, 2000)
  // Re-check identity when a previously authenticated page is restored from bfcache.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload()
  })
})
