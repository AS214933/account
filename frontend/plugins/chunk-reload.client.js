// During a staggered release, do not automatically resubmit a form or consume a
// validation link. Show an explicit, recoverable load error if a route chunk is missing.
export default defineNuxtPlugin((nuxt) => {
  nuxt.hook('app:chunkError', () => showError({ statusCode: 503, statusMessage: 'Asset unavailable' }))
})
