import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { handle, classify } from '../edge/core.ts'
import { entries, pages, flows, host, nativeFlows, flowAt, sourceReturn } from '../shared/portal.ts'
import cloudflare from '../release/cloudflare/index.js'
import esa from '../release/esa/index.js'

const origin = 'https://' + host
const manifest = JSON.parse(await readFile('release/routes.json', 'utf8'))
const req = (path, init) => new Request(origin + path, init)
const sha = (bytes, encoding = 'hex') => createHash('sha256').update(bytes).digest(encoding)
const noFetch = () => assert.fail('unexpected fetch')
const runtime = {
  platform: 'cloudflare',
  version: 'unit',
  shell: '<body/>',
  worker: '',
  scriptHashes: '',
  origin: noFetch,
  asset: noFetch
}

test('only the intended enrollment flows are reachable from portal routes', () => {
  assert.equal(flows[flowAt('/register')], 'h11-public-enrollment')
  assert.equal(flows[flowAt('/register/internal/')], 'h11-internal-enrollment')
  assert.equal(flowAt('/register/internal/more'), undefined)
  assert.equal(flowAt('/if/flow/h11-regional-enrollment-draft'), undefined)
  assert.equal(Object.keys(entries).filter((path) => path.startsWith('/register')).length, 2)
})
test('the same HTML is served on both platforms even for deep links and OAuth queries', async () => {
  const files = new Set()
  for (const path of [...pages, ...Object.keys(nativeFlows)]) {
    for (const client of [cloudflare, esa]) {
      const address = path + (path === '/' ? '' : '/?state=a%2Bb&flow_token=one-time-123')
      const res = await client.fetch(req(address))
      assert.equal(res.status, 200, path)
      const html = await res.text()
      assert.ok(html.startsWith('<!DOCTYPE html>'))
      assert.match(html, /<link\b[^>]*rel="modulepreload"[^>]*\/h11\/_nuxt\//)
      assert.doesNotMatch(html, /<link\b(?=[^>]*rel="prefetch")(?=[^>]*as="script")[^>]*>/)
      assert.ok(!html.includes('one-time-123'))
      files.add(sha(html))
      assert.equal(res.headers.get('X-H11-Release'), manifest.version)
      assert.match(res.headers.get('cache-control'), /no-store/)
      assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
      assert.equal(res.headers.get('set-cookie'), null)
      assert.equal(res.headers.get('x-frame-options'), 'DENY')
      const csp = res.headers.get('content-security-policy')
      assert.ok(csp.includes("frame-ancestors 'none'"))
      for (const [, code] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
        if (code) assert.ok(csp.includes("'sha256-" + sha(code, 'base64') + "'"))
      }
    }
  }
  assert.equal(files.size, 1)
})
test('the route manifest includes both providers and the actual query-bearing URLs', () => {
  for (const path of [...pages, ...Object.keys(nativeFlows), sourceReturn]) {
    const url = host + path + (path === '/' ? '' : '/?client_id=abc&state=x%2Fy')
    assert.ok(
      manifest.routes.some((pattern) =>
        pattern.endsWith('*') ? url.startsWith(pattern.slice(0, -1)) : url === pattern
      ),
      url
    )
    assert.ok(manifest.esaRoutes.exact.includes(path))
  }
  assert.ok(!manifest.routes.includes(host + '/*'))
  assert.ok(!manifest.routes.includes(host + '/if/*'))
})
test('unknown flows, callbacks, admin, outposts and APIs pass through byte for byte', async () => {
  for (const path of [
    '/api/v3/core/users/me/',
    '/api/v3/flows/executor/h11-internal-enrollment/?query=x',
    '/flows/-/cancel/',
    '/flows/-/configure/01234567-89ab-4cde-8fab-0123456789ab/',
    '/if/flow/h11-email-mfa-setup/?h11_native=1',
    '/application/o/authorize/?client_id=A',
    '/source/oauth/callback/google/?state=1',
    '/if/admin/',
    '/if/user/',
    '/if/flow/initial-setup/',
    '/if/flow/h11-regional-enrollment-draft/',
    '/if/flow/h11-public-enrollment/?h11_native=1',
    '/.well-known/openid-configuration',
    '/outpost.goauthentik.io/auth/nginx',
    '/ws/client/',
    '/static/a.css',
    '/files/media/test.png',
    '/account-old',
    '/login/more',
    '/register%2Finternal',
    '/register//internal',
    '/if/user/settings/sources?h11_native=1'
  ]) {
    const request = req(path, { headers: { Cookie: 'fixture=only' } })
    const response = new Response('original', {
      status: 302,
      headers: { Location: '/if/flow/example/' }
    })
    response.headers.append('Set-Cookie', 'a=1; HttpOnly')
    response.headers.append('Set-Cookie', 'b=2; Secure')
    const actual = await handle(request, {
      ...runtime,
      origin: async (input) => {
        assert.strictEqual(input, request)
        return response
      }
    })
    assert.strictEqual(actual, response, path)
    assert.equal(actual.headers.getSetCookie().length, 2)
  }
})

test('known flow URLs stay on the custom portal despite Authentik UI flags', async () => {
  for (const path of [
    '/if/flow/default-authentication-flow/?sfe=1',
    '/if/flow/h11-public-enrollment/?inspector=available',
    '/if/flow/default-provider-authorization-explicit-consent/?inspector=available'
  ]) {
    const actual = await handle(req(path), { ...runtime, shell: '<!DOCTYPE html><body>portal</body>' })
    assert.equal(actual.status, 200, path)
    assert.match(await actual.text(), /portal/)
  }
})
test('origin POST is not buffered, retried or rewritten', async () => {
  for (const path of ['/api/v3/flows/executor/h11-email-change/', '/if/flow/h11-internal-enrollment/']) {
    const request = req(path, {
      method: 'POST',
      body: 'test-input',
      headers: { 'X-authentik-CSRF': 'fixture' }
    })
    let calls = 0
    await handle(request, {
      ...runtime,
      origin: async (input) => {
        calls++
        assert.strictEqual(input, request)
        assert.equal(input.bodyUsed, false)
        assert.equal(input.headers.get('X-authentik-CSRF'), 'fixture')
        assert.equal(await input.text(), 'test-input')
        return new Response(null, { status: 204 })
      }
    })
    assert.equal(calls, 1)
  }
})
test('protected headers never reach an asset binding and an asset miss is not HTML', async () => {
  const request = req('/h11/_nuxt/nonexistent.js?flow_token=example', {
    headers: { Cookie: 'fixture=1', Authorization: 'test', Referer: origin }
  })
  const result = await cloudflare.fetch(request, {
    ASSETS: {
      fetch: async (input) => {
        assert.equal(input.url, origin + '/h11/_nuxt/nonexistent.js')
        assert.deepEqual([...input.headers], [])
        return new Response(null, { status: 404 })
      }
    }
  })
  assert.equal(result.status, 404)
  assert.equal((await esa.fetch(request)).status, 404)
})

test('both functions serve the same worker without a shadowing static file', async () => {
  assert.equal(manifest.assets['/h11/sw.js'], undefined)
  const scripts = new Set()
  for (const client of [cloudflare, esa]) {
    const result = await client.fetch(req('/h11/sw.js?cache-bust=1'))
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('cache-control'), 'no-store, max-age=0')
    assert.equal(result.headers.get('service-worker-allowed'), '/')
    assert.equal(result.headers.get('content-type'), 'application/javascript; charset=utf-8')
    const script = await result.text()
    scripts.add(script)
    for (const path of Object.keys(manifest.assets)) {
      assert.equal(script.includes(path), /\.(?:js|css|woff2?)$/.test(path), path)
    }
    assert.equal((await client.fetch(req('/h11/sw.js', { method: 'HEAD' }))).body, null)
  }
  assert.equal(scripts.size, 1)
})
test('long cache headers apply only to successful immutable static resources', async () => {
  const assetPath = Object.keys(manifest.assets).find((path) => path.endsWith('.js'))
  for (const [path, status, mime, headers, immutable] of [
    [assetPath, 200, 'text/javascript; charset=utf-8', {}, true],
    [assetPath + '?test=1', 200, 'text/javascript', {}, false],
    [assetPath, 200, 'text/html', {}, false],
    [assetPath, 200, 'text/javascript', { 'Set-Cookie': 'test=1' }, false],
    [assetPath, 200, 'text/javascript', { 'Cache-Control': 'private, no-store' }, false],
    [assetPath, 404, 'text/javascript', {}, false],
    ['/h11/_nuxt/THIRD-PARTY.txt', 200, 'text/plain', {}, false],
    ['/h11/brand/logo-dark.png', 200, 'image/png', {}, false]
  ]) {
    const response = await handle(req(path), {
      ...runtime,
      asset: async () =>
        new Response('static', { status, headers: { 'Content-Type': mime, ...headers } })
    })
    assert.equal(response.headers.get('cache-control')?.includes('immutable') || false, immutable)
  }
})
test('private diagnostics, HEAD, wrong host and non-page verbs', async () => {
  for (const [platform, client] of [
    ['cloudflare', cloudflare],
    ['esa', esa]
  ]) {
    const res = await client.fetch(req('/h11/status?test=1'))
    assert.deepEqual(await res.json(), {
      service: 'hyperion-11-account',
      edge: platform,
      release: manifest.version
    })
    assert.equal((await client.fetch(new Request('https://another.example/login'))).status, 421)
    assert.equal((await client.fetch(req('/login', { method: 'HEAD' }))).body, null)
    assert.equal((await client.fetch(req('/login', { method: 'POST' }))).status, 405)
    assert.equal((await client.fetch(req('/h11/private.txt'))).status, 404)
    assert.equal((await client.fetch(req(sourceReturn))).headers.get('location'), '/account/connected')
    assert.equal(
      classify(new URL(origin + '/if/flow/default-authentication-flow/'), 'OPTIONS'),
      'origin'
    )
  }
})
test('compiled asset inventory includes matching fonts, brand and license', async () => {
  assert.match(await readFile('release/assets/h11/_nuxt/THIRD-PARTY.txt', 'utf8'), /UBUNTU FONT LICENCE/)
  assert.ok(Object.keys(manifest.assets).some((x) => x.endsWith('.woff2')))
  for (const [path, expected] of Object.entries(manifest.assets)) {
    const file = await readFile('release/assets' + path)
    assert.equal(sha(file), expected)
    if (path.endsWith('.js') || path.endsWith('.css')) {
      assert.doesNotMatch(
        file.toString(),
        /datatracker\.ietf|account\.ietf|X-Amz-Signature|h11-regional-enrollment-draft|BEGIN PRIVATE KEY/i
      )
    }
  }
  for (const kind of ['favicon', 'logo'])
    for (const theme of ['dark', 'light']) {
      assert.ok(manifest.assets['/h11/brand/' + kind + '-' + theme + '.png'])
    }
  assert.deepEqual(await readFile('release/assets/h11/LICENSE.txt'), await readFile('LICENSE'))
})
test('ESA functions-first uses Assets.fetch with a clean URL and headers', async () => {
  const url = '/h11/_nuxt/THIRD-PARTY.txt'
  const result = await esa.fetch(
    req(url + '?flow_token=private', { headers: { Cookie: 'test=1', Authorization: 'test' } }),
    {
      Assets: {
        fetch: async (request) => {
          assert.equal(request.url, origin + url)
          assert.deepEqual([...request.headers], [])
          return new Response(await readFile('release/assets' + url))
        }
      }
    }
  )
  assert.equal(sha(new Uint8Array(await result.arrayBuffer())), manifest.assets[url])
})
test('both configs are portable and point exclusively at the shared assets directory', async () => {
  const esaConfig = JSON.parse(await readFile('release/esa.jsonc', 'utf8'))
  const cfConfig = await readFile('release/wrangler.toml', 'utf8')
  assert.deepEqual(esaConfig.assets, { directory: './assets' })
  assert.equal(esaConfig.entry, './esa/index.js')
  assert.ok(!esaConfig.buildCommand && !esaConfig.installCommand)
  assert.match(cfConfig, /main = "cloudflare\/index.js"/)
  assert.match(cfConfig, /directory = "\.\/assets"/)
  assert.doesNotMatch(cfConfig, /^routes?\s*=/m)
  for (const [name, digest] of Object.entries(manifest.bundles)) {
    assert.equal(sha(await readFile('release/' + name + '/index.js')), digest)
  }
})
