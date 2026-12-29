import { handle } from './core.ts'
import { release } from './release.ts'

interface Bindings {
  ASSETS: { fetch: (request: Request) => Promise<Response> }
}
export default {
  async fetch(request: Request, env: Bindings) {
    return handle(request, {
      ...release,
      platform: 'cloudflare',
      origin: (req) => fetch(req, { redirect: 'manual' }),
      asset: (req) => env.ASSETS.fetch(req)
    })
  }
}
