// Check both the normal and the pre-bundled paths in the pinned ESA CLI's offline
// ZIP writer. Do not run the CLI entrypoint, login, commit, deployment or route APIs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'

const cli = resolve('.cache/esa-tools/node_modules/esa-cli')
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const pkg = await json(resolve(cli, 'package.json')).catch(() => null)
assert.equal(
  pkg?.version,
  '1.0.14',
  'Install esa-cli@1.0.14 in .cache/esa-tools as described in docs/verification.md'
)
const { default: compress } = await import(pathToFileURL(resolve(cli, 'dist/utils/compress.js')))
const manifest = await json('release/routes.json')
const stage = await mkdtemp(resolve(tmpdir(), 'h11-esa-'))
const sha = (data) => createHash('sha256').update(data).digest('hex')
try {
  await cp('release', stage, { recursive: true })
  for (const skipBundle of [false, true]) {
    const { zip, fileList, dynamicSources } = await compress(
      undefined,
      undefined,
      false,
      stage,
      skipBundle
    )
    assert.deepEqual(dynamicSources, ['esa/index.js'])
    assert.deepEqual(
      fileList.sort(),
      ['routine/index.js', ...Object.keys(manifest.assets).map((x) => 'assets' + x)].sort()
    )
    for (const [path, expected] of Object.entries(manifest.assets)) {
      assert.equal(sha(zip.readFile('assets' + path)), expected, path)
    }
    const bytes = zip.readFile('routine/index.js')
    if (skipBundle) assert.equal(sha(bytes), manifest.bundles.esa)
    const { default: entry } = await import('data:text/javascript;base64,' + bytes.toString('base64'))
    const status = await entry.fetch(new Request('http://localhost/h11/status'))
    assert.equal((await status.json()).release, manifest.version)
    const shell = await entry.fetch(new Request('http://localhost/register/internal?state=fixture-only'))
    assert.equal(shell.status, 200)
    assert.equal(shell.headers.get('x-h11-release'), manifest.version)
    assert.doesNotMatch(await shell.text(), /fixture-only/)
    console.log(
      'ESA CLI ' +
        pkg.version +
        ' · ' +
        (skipBundle ? 'prebuilt' : 'rebundled') +
        ' · ' +
        fileList.length +
        ' ZIP entries · ' +
        zip.toBuffer().length +
        ' bytes OK'
    )
  }
} finally {
  await rm(stage, { recursive: true, force: true })
}
