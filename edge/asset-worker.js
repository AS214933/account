// H11_ASSETS contains only versioned JS, CSS and fonts from the build manifest.
const assets = new Set(H11_ASSETS)
const name = 'h11-static-v2'

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

async function activate() {
  const scope = new URL(self.registration.scope).pathname
  if (scope === '/h11/' || scope === '/') {
    // Retire older registrations of this script without touching other workers.
    await self.registration.unregister()
    return
  }
  await self.clients.claim()
  try {
    await caches.delete('h11-runtime-v1')
    const cache = await caches.open(name)
    const obsolete = (await cache.keys()).filter((r) => !assets.has(new URL(r.url).pathname))
    await Promise.all(obsolete.map((r) => cache.delete(r)))
  } catch {
    // Storage can be disabled in private browsing.
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !['script', 'style', 'font'].includes(request.destination)) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.search || !assets.has(url.pathname)) return
  if (request.headers.has('Authorization') || request.headers.has('Range')) return
  const response = load(request)
  event.respondWith(response.then(({ result }) => result))
  event.waitUntil(response.then(({ saved }) => saved).catch(() => {}))
})

async function load(request) {
  let cache
  try {
    cache = await caches.open(name)
    const hit = await cache.match(request)
    if (hit) return { result: hit }
  } catch {
    // A cache failure must never prevent the browser from loading the asset.
  }
  const result = await fetch(request, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  const mime = result.headers.get('Content-Type')?.split(';')[0].trim() || ''
  const types = {
    script: /^(?:application|text)\/javascript$/,
    style: /^text\/css$/,
    font: /^(?:font\/woff2?|application\/(?:font-woff|octet-stream))$/
  }
  if (
    !cache ||
    result.status !== 200 ||
    result.redirected ||
    !types[request.destination].test(mime) ||
    /private|no-store/i.test(result.headers.get('Cache-Control') || '')
  )
    return { result }
  return { result, saved: cache.put(request.url, result.clone()) }
}
