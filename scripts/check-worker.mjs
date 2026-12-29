// Use the real Workers runtime and the generated assets binding on loopback only.
// Skip origin paths entirely. No remote resource or platform credentials are necessary.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

process.env.WRANGLER_SEND_METRICS = 'false'
const { unstable_dev } = await import('wrangler')
const manifest = JSON.parse(await readFile('release/routes.json', 'utf8'))
const worker = await unstable_dev('release/cloudflare/index.js', {
  config: 'release/wrangler.toml',
  ip: '127.0.0.1',
  port: 0,
  local: true,
  inspect: false,
  logLevel: 'error',
  persist: false,
  experimental: {
    disableExperimentalWarning: true,
    forceLocal: true,
    liveReload: false,
    watch: false,
    disableDevRegistry: true,
    showInteractiveDevSession: false
  }
})
try {
  const getLocal = (path) =>
    fetch('http://127.0.0.1:' + worker.port + path, {
      redirect: 'manual',
      signal: AbortSignal.timeout(8000)
    })
  const health = await getLocal('/h11/status')
  assert.equal(health.status, 200)
  const status = await health.json()
  assert.equal(status.edge, 'cloudflare')
  assert.equal(status.release, manifest.version)
  const deep = await getLocal('/if/flow/h11-public-enrollment/?flow_token=fixture-only')
  assert.equal(deep.status, 200)
  assert.match(deep.headers.get('cache-control'), /no-store/)
  assert.doesNotMatch(await deep.text(), /fixture-only/)
  for (const [path, sha] of Object.entries(manifest.assets)) {
    const response = await getLocal(path)
    assert.equal(response.status, 200, path)
    assert.equal(
      createHash('sha256')
        .update(new Uint8Array(await response.arrayBuffer()))
        .digest('hex'),
      sha,
      path
    )
  }
  assert.equal((await getLocal('/h11/_nuxt/missing.js')).status, 404)
  console.log(
    'Local Workers runtime · ' +
      manifest.version +
      ' · ' +
      Object.keys(manifest.assets).length +
      ' assets OK'
  )
} finally {
  await worker.stop()
}
