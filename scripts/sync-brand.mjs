import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Only public branding is needed. Never persist temporary object-store URLs or cookies.
const origin = 'https://sso.haori.ink'
const dest = fileURLToPath(new URL('../public/h11/brand/', import.meta.url))
async function get(path) {
  const url = new URL(path, origin)
  if (url.origin !== origin || url.username || url.password)
    throw new Error('Unexpected source for branding')
  const r = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  })
  if (!r.ok) throw new Error('Brand request failed (' + r.status + ')')
  return r
}
async function sync() {
  const data = await (await get('/api/v3/core/brands/current/')).json()
  if (data.branding_title !== 'Hyperion 11') throw new Error('Unexpected brand')
  const images = []
  for (const kind of ['logo', 'favicon']) {
    for (const theme of ['light', 'dark']) {
      const src = data['branding_' + kind + '_themed_urls']?.[theme]
      if (!src) throw new Error('Missing themed image')
      const buffer = Buffer.from(await (await get(src)).arrayBuffer())
      if (
        buffer.length > 4 * 1024 * 1024 ||
        buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
      ) {
        throw new Error('Unexpected PNG')
      }
      images.push({ filename: kind + '-' + theme + '.png', buffer })
    }
  }
  await mkdir(dest, { recursive: true })
  for (const { filename, buffer } of images) {
    await writeFile(dest + filename, buffer)
    console.log(filename, buffer.readUInt32BE(16), '×', buffer.readUInt32BE(20))
  }
}
sync().catch((error) => {
  console.error('Could not synchronize public branding.', error.message)
  process.exitCode = 1
})
