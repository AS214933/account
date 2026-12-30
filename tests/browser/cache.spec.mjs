import { test, expect } from '@playwright/test'

test.use({ serviceWorkers: 'allow' })

for (const edge of ['cloudflare', 'esa']) {
  test(
    edge + ' 登录页可复用脚本，登录挑战、重定向和查询参数均不进入缓存',
    async ({ page, context, baseURL }) => {
      test.slow()
      await context.addCookies([{ url: baseURL, name: 'test_edge', value: edge }])
      const responses = []
      page.on('response', (response) => {
        const url = new URL(response.url())
        if (url.origin === baseURL)
          responses.push({ path: url.pathname, sw: response.fromServiceWorker() })
      })
      const doc = await page.goto('/login')
      expect(doc.headers()['x-test-edge']).toBe(edge)
      await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
        .toBe(baseURL + '/h11/sw.js')
      const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
      expect(scope).toBe(baseURL + '/login')
      const getPaths = () =>
        page.evaluate(async () => (await (await caches.open('h11-static-v2')).keys()).map((r) => r.url))
      await page.reload()
      await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
      await expect.poll(async () => (await getPaths()).some((url) => url.endsWith('.js'))).toBe(true)
      const items = await getPaths()
      expect(
        items.every((url) => /^\/h11\/_nuxt\/[\w.-]+\.(?:js|css|woff2?)$/.test(new URL(url).pathname))
      ).toBe(true)
      const script = items.find((url) => url.endsWith('.js'))
      await page.evaluate(async (url) => {
        await fetch(url + '?test=private')
        await fetch('/h11/status')
        await fetch('/api/v3/core/users/me/')
      }, script)
      // A response labelled "fromServiceWorker" can itself come from the network.
      // Refuse network requests for warm URLs, including redundant prefetch hints.
      const misses = []
      await context.route(baseURL + '/h11/_nuxt/**', (route) => {
        const url = route.request().url()
        if (!items.includes(url)) return route.continue()
        misses.push(new URL(url).pathname)
        return route.abort()
      })
      responses.length = 0
      await page.reload()
      await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
      expect(responses.some((r) => r.sw && r.path === new URL(script).pathname)).toBe(true)
      expect(misses).toEqual([])
      expect(responses.some((r) => !r.sw && r.path.startsWith('/api/v3/flows/executor/'))).toBe(true)
      expect(responses.filter((r) => r.sw && !r.path.startsWith('/h11/_nuxt/'))).toEqual([])
      expect(
        (await getPaths()).every((url) => url.startsWith(baseURL + '/h11/_nuxt/') && !url.includes('?'))
      ).toBe(true)
      expect(
        await page.evaluate(async () =>
          Boolean(await navigator.serviceWorker.getRegistration('/if/admin/'))
        )
      ).toBe(false)
    }
  )
}
