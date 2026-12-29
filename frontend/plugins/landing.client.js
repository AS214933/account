// Vue Router may reserialize percent escapes before mounting the first page.
// Consume the incoming query once, in memory, only on the original navigation.
let landing = new URL(window.location.href)
export default defineNuxtPlugin({
  name: 'h11-landing',
  enforce: 'pre',
  setup(nuxt) {
    nuxt.hook('page:finish', () => {
      landing = null
    })
    return {
      provide: {
        incomingQuery() {
          const initial = landing
          landing = null
          const current = new URL(window.location.href)
          if (
            initial &&
            current.pathname === initial.pathname &&
            current.searchParams.toString() === initial.searchParams.toString()
          )
            return initial.search
          return current.search
        }
      }
    }
  }
})
