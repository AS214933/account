import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, cp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { checkPackage, prepareTransition } from '../scripts/transition.mjs'

test('two-phase promotion carries old and new chunks in both packages, rejects collisions and corruption', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'h11-transition-'))
  try {
    const current = await checkPackage('release')
    const previous = join(dir, 'previous')
    await cp('release', previous, { recursive: true })
    const manifest = structuredClone(current)
    manifest.version = '0123456789abcdef'
    const fixture = '/h11/_nuxt/previous.js'
    const fresh = Object.keys(manifest.assets).find((path) => /^\/h11\/_nuxt\/.+\.js$/.test(path))
    delete manifest.assets[fresh]
    const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
    const save = () => writeFile(join(previous, 'routes.json'), JSON.stringify(manifest))
    await writeFile(join(previous, 'assets' + fixture), 'previous')
    manifest.assets[fixture] = digest('previous')
    await save()
    const dest = await prepareTransition(previous, 'release', dir)
    const preload = await checkPackage(join(dest, '1-preload'))
    const switched = await checkPackage(join(dest, '2-switch'))
    assert.equal(preload.version, manifest.version)
    assert.equal(switched.version, current.version)
    for (const step of [preload, switched]) {
      assert.equal(step.assets[fixture], digest('previous'))
      assert.equal(step.assets[fresh], current.assets[fresh])
    }
    await assert.rejects(prepareTransition(previous, 'release', dir), /EEXIST/)
    await writeFile(join(previous, 'assets' + fresh), 'changed')
    manifest.assets[fresh] = digest('changed')
    await save()
    await assert.rejects(prepareTransition(previous, 'release', dir), /Chunk collision/)
    await writeFile(join(previous, 'assets' + fixture), 'corrupted')
    await assert.rejects(checkPackage(previous), /Asset mismatch/)
    assert.equal(await readFile(join(dest, '2-switch/assets' + fixture), 'utf8'), 'previous')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
