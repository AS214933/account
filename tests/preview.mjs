// Local-only browser harness. No request may resolve a production upstream.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import cf from '../release/cloudflare/index.js'
import esa from '../release/esa/index.js'
import { demoOrigin } from './demo.mjs'

const testMode = process.argv.includes('--test')
const port = testMode ? 4181 : 4182
const local = 'http://127.0.0.1:' + port
const manifest = JSON.parse(await readFile('release/routes.json', 'utf8'))
const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain'
}
async function asset(request) {
  const path = new URL(request.url).pathname
  if (!Object.hasOwn(manifest.assets, path)) return new Response(null, { status: 404 })
  const data = await readFile('release/assets' + path)
  return new Response(data, {
    headers: { 'Content-Type': mime[extname(path)] || 'application/octet-stream' }
  })
}

// Both adapters call fetch only for passthrough. Bind that to the same test endpoint.
globalThis.fetch = demoOrigin
const server = createServer(async (req, res) => {
  try {
    const target = new URL(req.url, local)
    // WebAuthn needs a hostname as RP ID. Keep the alternate host test-only
    // and serve it directly, with the listener still bound to loopback.
    const validHost =
      req.headers.host === '127.0.0.1:' + port || (testMode && req.headers.host === 'localhost:' + port)
    if (target.origin !== local || !validHost) {
      res.writeHead(400).end()
      return
    }
    const request = new Request(target, { method: req.method, headers: req.headers, redirect: 'manual' })
    const domestic = req.headers.cookie?.includes('test_edge=esa')
    const data = domestic
      ? Object.hasOwn(manifest.assets, target.pathname) &&
        !req.headers.cookie?.includes('esa_first=function')
        ? await asset(request)
        : await esa.fetch(request, { Assets: { fetch: asset } })
      : await cf.fetch(request, { ASSETS: { fetch: asset } })
    res.writeHead(data.status, {
      ...Object.fromEntries(data.headers),
      'x-test-edge': domestic ? 'esa' : 'cloudflare'
    })
    res.end(Buffer.from(await data.arrayBuffer()))
  } catch {
    console.error('本机预览无法处理该请求。')
    res.writeHead(500).end()
  }
})
server.listen(port, '127.0.0.1', () =>
  console.log('Hyperion 11 本机只读预览 · ' + local + '/__preview/ · 请勿输入真实凭证')
)
if (process.argv.includes('--review')) setTimeout(() => server.close(), 2 * 60 * 60 * 1000).unref()
