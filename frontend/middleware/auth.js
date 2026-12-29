export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore()
  if (!auth.ready) await auth.fetchSession()
  if (!auth.isAuthenticated && !auth.error) {
    return navigateTo({ path: '/login', query: { returnTo: to.path } }, { replace: true })
  }
})
