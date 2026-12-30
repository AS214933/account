export default defineNuxtPlugin(async () => {
  const auth = useAuthStore()
  // Public flow pages can start their Authentik executor immediately. The
  // account shell and the root redirect still need a session bootstrap.
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  if (path === '/' || path.startsWith('/account')) void auth.fetchSession()
  // Re-check identity when a previously authenticated page is restored from bfcache.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload()
  })
})
