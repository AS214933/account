import { canonical, host, nativeFlows, portalPath, sourceReturn } from '../shared/portal.ts'

export type Runtime = {
  platform: 'cloudflare' | 'esa'
  shell: string
  worker: string
  version: string
  scriptHashes: string
  origin: (request: Request) => Promise<Response>
  asset: (request: Request) => Promise<Response>
}

export function classify(url: URL, method: string) {
  const path = url.pathname
  const read = method === 'GET' || method === 'HEAD'
  if (path.startsWith('/h11/')) {
    if (!read) return 'reject'
    if (path === '/h11/status') return 'status'
    if (path === '/h11/sw.js') return 'worker'
    return /^\/h11\/(?:brand|_nuxt)\/[\w./-]+$/.test(path) || path === '/h11/LICENSE.txt'
      ? 'asset'
      : 'missing'
  }
  if (canonical(path) === sourceReturn && read && url.searchParams.get('h11_native') !== '1')
    return 'connected'
  if (!portalPath(path)) return 'origin'
  // Known Authentik flow URLs are entry points into the custom portal. The
  // explicit h11_native switch remains available for the original interface.
  // Query flags such as inspector and sfe must not silently put users back on
  // the slower Authentik page when the portal already knows this flow.
  if (Object.hasOwn(nativeFlows, canonical(path)) && !read) return 'origin'
  if (Object.hasOwn(nativeFlows, canonical(path)) && url.searchParams.get('h11_native') === '1')
    return 'origin'
  return read ? 'portal' : 'reject'
}

function privateHeaders(runtime: Runtime) {
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
    'X-H11-Release': runtime.version
  }
}

function csp(hashes: string) {
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "script-src 'self' " + hashes + ' https://challenges.cloudflare.com',
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://challenges.cloudflare.com",
    "img-src 'self' data: blob: https:",
    "frame-src 'self' https://challenges.cloudflare.com",
    "form-action 'self' https:"
  ].join('; ')
}

// The original request goes straight through where it belongs to authentik. No cookie jar,
// per-POP session, cloned POST, redirect following or response reserialization here.
export async function handle(request: Request, runtime: Runtime): Promise<Response> {
  const url = new URL(request.url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!local && (url.hostname !== host || url.protocol !== 'https:')) {
    return new Response(null, { status: 421 })
  }
  const route = classify(url, request.method)
  if (route === 'origin') return runtime.origin(request)
  const head = request.method === 'HEAD'
  if (route === 'worker') {
    // Serve from both functions even when ESA delivers static files before invoking the function.
    return new Response(head ? null : runtime.worker, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        'Service-Worker-Allowed': '/',
        'Content-Type': 'application/javascript; charset=utf-8',
        'X-Content-Type-Options': 'nosniff'
      }
    })
  }
  if (route === 'asset') {
    // Assets receive no Cookie, Authorization, Referer or callback query, even for an asset miss.
    const bare = new Request(url.origin + url.pathname, { method: request.method })
    const response = await runtime.asset(bare)
    if (
      url.search ||
      response.status !== 200 ||
      response.headers.has('Set-Cookie') ||
      /private|no-store/i.test(response.headers.get('Cache-Control') || '') ||
      !/^\/h11\/_nuxt\/(?:[\w.-]+\.)?[\w-]{8}\.(?:js|css|woff2?)$/.test(url.pathname) ||
      !/^(?:application\/(?:javascript|font-woff|octet-stream)|text\/(?:javascript|css)|font\/woff2?)(?:;|$)/i.test(
        response.headers.get('Content-Type') || ''
      )
    )
      return response
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'public, max-age=31536000, immutable')
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    })
  }
  const base = privateHeaders(runtime)
  if (route === 'connected')
    return new Response(null, { status: 302, headers: { ...base, Location: '/account/connected' } })
  if (route === 'missing' || route === 'reject') {
    return new Response(null, {
      status: route === 'reject' ? 405 : 404,
      headers: route === 'reject' ? { ...base, Allow: 'GET, HEAD' } : base
    })
  }
  if (route === 'status') {
    const data = JSON.stringify({
      service: 'hyperion-11-account',
      edge: runtime.platform,
      release: runtime.version
    })
    return new Response(head ? null : data, {
      headers: { ...base, 'Content-Type': 'application/json; charset=utf-8' }
    })
  }
  return new Response(head ? null : runtime.shell, {
    headers: {
      ...base,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': csp(runtime.scriptHashes)
    }
  })
}
