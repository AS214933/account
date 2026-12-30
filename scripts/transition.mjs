// Offline only. Stage both sets of content-addressed chunks while retaining the shell,
// security policy and entry points of the selected version on each side of an upgrade.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { host } from '../shared/portal.ts'

const chunk = /^\/h11\/_nuxt\/[\w.-]+\.(?:js|css|woff2?)$/
const publicFile =
  /^\/h11\/(?:brand\/(?:logo|favicon)-(?:dark|light)\.png|LICENSE\.txt|sw\.js|_nuxt\/THIRD-PARTY\.txt)$/
const entries = ['cloudflare', 'esa']
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const read = async (dir, name) => readFile(resolve(dir, name))

export async function checkPackage(dir) {
  const manifest = JSON.parse(await read(dir, 'routes.json'))
  assert.equal(manifest.host, host)
  assert.match(manifest.version, /^[0-9a-f]{16}$/)
  assert.equal(typeof manifest.features.emailRecovery, 'boolean')
  for (const platform of entries) {
    assert.equal(
      digest(await read(dir, platform + '/index.js')),
      manifest.bundles[platform],
      platform + ' bundle'
    )
  }
  const esaConfig = JSON.parse(await read(dir, 'esa.jsonc'))
  assert.equal(esaConfig.entry, './esa/index.js')
  assert.deepEqual(esaConfig.assets, { directory: './assets' })
  assert.ok(!esaConfig.installCommand && !esaConfig.buildCommand)
  const cfConfig = (await read(dir, 'wrangler.toml')).toString()
  assert.match(cfConfig, /^directory = "\.\/assets"$/m)
  assert.match(cfConfig, /^main = "cloudflare\/index.js"$/m)
  assert.doesNotMatch(cfConfig, /^routes?\s*=/m)
  assert.ok(manifest.assets['/h11/LICENSE.txt'] && manifest.assets['/h11/brand/logo-light.png'])
  for (const [path, sha] of Object.entries(manifest.assets)) {
    assert.ok(chunk.test(path) || publicFile.test(path), 'Unexpected release path ' + path)
    assert.equal(digest(await read(dir, 'assets' + path)), sha, 'Asset mismatch ' + path)
  }
  return manifest
}

export async function prepareTransition(previous, current, output) {
  const a = await checkPackage(previous)
  const b = await checkPackage(current)
  assert.notEqual(a.version, b.version, 'Both directories contain the same version')
  for (const [path, sha] of Object.entries(a.assets)) {
    if (chunk.test(path) && b.assets[path]) assert.equal(b.assets[path], sha, 'Chunk collision ' + path)
  }
  const destination = resolve(output, a.version + '-to-' + b.version)
  await mkdir(output, { recursive: true })
  await mkdir(destination) // Never overwrite or merge with an existing release.
  for (const [step, dir, base, extraDir, extra] of [
    ['1-preload', previous, a, current, b],
    ['2-switch', current, b, previous, a]
  ]) {
    const folder = resolve(destination, step)
    const copy = async (from, name) => {
      const path = resolve(folder, name)
      await mkdir(dirname(path), { recursive: true })
      await copyFile(resolve(from, name), path)
    }
    const assets = { ...base.assets }
    for (const name of ['cloudflare/index.js', 'esa/index.js', 'wrangler.toml', 'esa.jsonc'])
      await copy(dir, name)
    for (const path of Object.keys(assets)) await copy(dir, 'assets' + path)
    for (const [path, sha] of Object.entries(extra.assets)) {
      // A legacy static script would shadow the function's Service-Worker-Allowed header on ESA.
      if (path === '/h11/sw.js') continue
      if (!(chunk.test(path) || publicFile.test(path)) || assets[path]) continue
      await copy(extraDir, 'assets' + path)
      assets[path] = sha
    }
    await writeFile(
      resolve(folder, 'routes.json'),
      JSON.stringify({ ...base, assets, compatibleAssetsFrom: extra.version }, null, 2) + '\n'
    )
    await checkPackage(folder)
  }
  return destination
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]) {
    console.log(
      'Offline transition packages:',
      await prepareTransition(process.argv[2], 'release', 'artifacts')
    )
  } else {
    const result = await checkPackage('release')
    console.log('Offline package verified:', result.version, Object.keys(result.assets).length, 'assets')
  }
}
