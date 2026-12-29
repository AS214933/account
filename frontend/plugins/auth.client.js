export default defineNuxtPlugin(async () => {
  const auth = useAuthStore()
  await auth.fetchSession()
  // Re-check identity when a previously authenticated page is restored from bfcache.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload()
  })
})
