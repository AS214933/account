import { defineStore } from 'pinia'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const ready = ref(false)
  const error = ref('')
  const isAuthenticated = computed(() => Boolean(user.value))
  const ak = useAuthentik()
  let generation = 0
  function setUser(value) {
    generation++
    user.value = value
    error.value = ''
    ready.value = true
  }
  async function fetchSession() {
    const mine = ++generation
    try {
      const body = await ak('/core/users/me/', { timeout: 12000 })
      if (generation !== mine) return
      const current = body?.user ?? body
      if (!current || typeof current !== 'object') throw new Error('Unexpected response')
      setUser(isAnonymous(current) ? null : toSessionUser(current))
    } catch (e) {
      if (generation !== mine) return
      setUser(null)
      if (![401, 403].includes(e?.statusCode ?? e?.status)) error.value = humanError(e)
    }
    return user.value
  }
  return { user, ready, error, isAuthenticated, fetchSession, setUser }
})
