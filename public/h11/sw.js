const CACHE = 'h11-runtime-v1'

function isStaticAsset(url) {
  return url.origin === self.location.origin && /^\/h11\/_nuxt\/.+/.test(url.pathname)
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('h11-runtime-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || !isStaticAsset(url)) return
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (response.ok) {
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, response.clone())))
        }
        return response
      })
    })
  )
})
