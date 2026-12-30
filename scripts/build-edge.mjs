import { build } from 'esbuild'
import { cp, mkdir, readFile, writeFile, readdir, realpath, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { host, pages, nativeFlows, sourceReturn } from '../shared/portal.ts'

const root = resolve('.output/public')
const html = await readFile(resolve(root, 'index.html'), 'utf8')
if (!html.includes('/h11/_nuxt/')) throw new Error('Build the Nuxt SPA first')
const hash = (s, format = 'hex') => createHash('sha256').update(s).digest(format)
const scriptHashes = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))
  .map((m) => m[1])
  .filter(Boolean)
  .map((js) => "'sha256-" + hash(js, 'base64') + "'")
  .join(' ')

// nuxt generate links dist/ to .output/public. Keep all worker code and manifests
// outside that public tree. Remove only our own previous asset set.
const folder = resolve('release')
await mkdir(folder, { recursive: true })
if ((await realpath(folder)) !== resolve(await realpath('.'), 'release'))
  throw new Error('Unexpected release path')
const staticDir = resolve(folder, 'assets/h11')
await rm(resolve(folder, 'assets'), { recursive: true, force: true })
await mkdir(staticDir, { recursive: true })
await cp(resolve(root, 'h11'), staticDir, { recursive: true })
await cp('LICENSE', resolve(staticDir, 'LICENSE.txt'))
const assets = {}
for (const name of (await readdir(staticDir, { recursive: true, withFileTypes: true })).filter((d) =>
  d.isFile()
)) {
  const path = resolve(name.parentPath, name.name)
  const id = '/h11/' + path.slice(staticDir.length + 1).replaceAll('\\', '/')
  if (!/^\/h11\/(?:_nuxt\/|brand\/|LICENSE\.txt$)/.test(id) || path.endsWith('.map'))
    throw new Error('Unintended asset ' + id)
  assets[id] = hash(await readFile(path))
}
if (!assets['/h11/brand/logo-light.png']) throw new Error('Brand files missing')
const cacheable = Object.keys(assets)
  .filter((path) => /^\/h11\/_nuxt\/(?:[\w.-]+\.)?[\w-]{8}\.(?:js|css|woff2?)$/.test(path))
  .sort()
const worker = (
  await build({
    entryPoints: ['edge/asset-worker.js'],
    bundle: true,
    write: false,
    minify: true,
    target: 'es2022',
    define: { H11_ASSETS: JSON.stringify(cacheable) }
  })
).outputFiles[0].text
// Cloudflare's route matcher includes the query string. The trailing wildcard keeps
// OAuth state and activation links on this worker. classify() still checks exact paths.
const paths = [...pages, ...Object.keys(nativeFlows), sourceReturn]
const routes = [
  host + '/',
  ...[
    '/login',
    '/logout',
    '/register',
    '/recover',
    '/account',
    '/signed-out',
    '/h11/',
    ...Object.keys(nativeFlows),
    sourceReturn
  ].map((p) => host + p + '*')
]
const esaRoutes = {
  host,
  methods: ['GET', 'HEAD'],
  exact: paths.flatMap((p) => (p === '/' ? ['/'] : [p, p + '/'])),
  prefix: ['/h11/'],
  excludeQuery: { h11_native: '1' }
}
const inputs = ['core.ts', 'release.ts', 'esa.ts', 'cloudflare.ts'].map((f) =>
  readFile('edge/' + f, 'utf8')
)
const config = JSON.parse(await readFile('esa.jsonc', 'utf8'))
const esaConfig = {
  name: config.name,
  entry: config.entry.replace('./release/', './'),
  assets: { directory: config.assets.directory.replace('./release/', './') }
}
const cfConfig = (await readFile('wrangler.toml', 'utf8')).replaceAll('release/', '')
const version = hash(
  JSON.stringify([
    html,
    worker,
    routes,
    esaRoutes,
    esaConfig,
    cfConfig,
    Object.entries(assets).sort(),
    await Promise.all(inputs),
    await readFile('shared/portal.ts', 'utf8')
  ])
).slice(0, 16)
const bundles = {}
for (const platform of ['cloudflare', 'esa']) {
  const out = 'release/' + platform + '/index.js'
  const result = await build({
    entryPoints: ['edge/' + platform + '.ts'],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: {
      H11_HTML: JSON.stringify(html),
      H11_WORKER: JSON.stringify(worker),
      H11_RELEASE: JSON.stringify(version),
      H11_HASHES: JSON.stringify(scriptHashes)
    },
    metafile: true
  })
  bundles[platform] = hash(await readFile(out))
  console.log(platform, version, result.metafile.outputs[out].bytes, 'bytes')
}
const recovery = html.match(/"?emailRecovery"?\s*:\s*(true|false)/)
if (!recovery) throw new Error('Missing recovery setting in static site')
const features = { emailRecovery: recovery[1] === 'true' }
await writeFile('release/esa.jsonc', JSON.stringify(esaConfig, null, 2) + '\n')
await writeFile('release/wrangler.toml', cfConfig)
await writeFile(
  'release/routes.json',
  JSON.stringify({ host, version, features, routes, esaRoutes, assets, bundles }, null, 2) + '\n'
)
