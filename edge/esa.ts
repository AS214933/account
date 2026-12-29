import { handle } from './core.ts'
import { release } from './release.ts'

interface Bindings {
  Assets?: { fetch: (request: Request) => Promise<Response> }
}

// Default ESA routing serves existing assets first. Also handle functions-first
// projects via ESA's case-sensitive Assets binding. A miss must never return SPA HTML.
// Scope ESA triggers to the route manifest. cdnProxy keeps unexpected fall-through on
// the configured site origin instead of resolving the public, split-horizon hostname.
export default {
  async fetch(request: Request, env?: Bindings) {
    const init: RequestInit & { cdnProxy: boolean } = { redirect: 'manual', cdnProxy: true }
    return handle(request, {
      ...release,
      platform: 'esa',
      origin: (req) => fetch(req, init),
      asset: async (req) =>
        env?.Assets?.fetch
          ? env.Assets.fetch(req)
          : new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    })
  }
}
