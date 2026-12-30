import { defineStore } from 'pinia'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const ready = ref(false)
  const error = ref('')
  const isAuthenticated = computed(() => Boolean(user.value))
  const ak = useAuthentik()
  let generation = 0
  let pending = null
  function setUser(value) {
    generation++
    user.value = value
    error.value = ''
    ready.value = true
  }
  function fetchSession() {
    if (pending) return pending
    const mine = ++generation
    pending = (async () => {
      try {
        const body = await ak('/core/users/me/', { timeout: 12000 })
        if (generation !== mine) return user.value
        const current = body?.user ?? body
        if (!current || typeof current !== 'object') throw new Error('Unexpected response')
        setUser(isAnonymous(current) ? null : toSessionUser(current))
      } catch (e) {
        if (generation !== mine) return user.value
        setUser(null)
        if (![401, 403].includes(e?.statusCode ?? e?.status)) error.value = humanError(e)
      } finally {
        pending = null
      }
      return user.value
    })()
    return pending
  }
  return { user, ready, error, isAuthenticated, fetchSession, setUser }
})
