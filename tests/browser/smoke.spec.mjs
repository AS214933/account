import { test, expect } from '@playwright/test'

test('页面和脚本分到不同边缘时仍使用相同版本，支持 ESA 函数优先', async ({ page, context, baseURL }) => {
  const assets = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (res) => {
    if (res.url().includes('/h11/_nuxt/')) assets.push([res.status(), res.headers()['x-test-edge']])
  })
  await page.route('**/login', async (route) => {
    const response = await route.fetch()
    await context.addCookies([
      { url: baseURL, name: 'test_edge', value: 'esa' },
      { url: baseURL, name: 'esa_first', value: 'function' }
    ])
    await route.fulfill({ response })
  })
  const pageResponse = await page.goto('/login')
  expect(pageResponse.headers()['x-test-edge']).toBe('cloudflare')
  await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
  expect(assets.length).toBeGreaterThan(1)
  expect(assets.every(([status, edge]) => status === 200 && edge === 'esa')).toBe(true)
  const esaStatus = await (await context.request.get(baseURL + '/h11/status')).json()
  expect(esaStatus.edge).toBe('esa')
  expect(esaStatus.release).toBe(pageResponse.headers()['x-h11-release'])
  await context.addCookies([{ url: baseURL, name: 'test_edge', value: 'cloudflare' }])
  await page.getByRole('link', { name: '创建账号' }).click()
  await expect(page.getByLabel('电子邮箱')).toBeVisible()
  expect(errors).toEqual([])
})

test('双端产物均可加载，主题与用户偏好保持一致', async ({ page, context, baseURL }) => {
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('403')) problems.push(msg.text())
  })
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: '登录' })).toBeVisible()
  await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
  await page.screenshot({ path: '.cache/login.png' })
  await page.getByRole('button', { name: /切换主题/ }).click()
  await page.getByRole('button', { name: /切换主题/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await context.addCookies([{ url: baseURL, name: 'test_edge', value: 'esa' }])
  const response = await page.reload()
  expect(response.headers()['x-test-edge']).toBe('esa')
  await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.screenshot({ path: '.cache/dark.png' })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: '.cache/mobile.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  expect(problems).toEqual([])
})

test('账号中心在桌面和窄屏均可访问', async ({ page, context, baseURL }) => {
  await context.addCookies([{ url: baseURL, name: 'demo', value: 'signed' }])
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  await expect(page.getByText('stella@example.org')).toBeVisible()
  await page.screenshot({ path: '.cache/account.png', fullPage: true })
  await page.setViewportSize({ width: 360, height: 720 })
  await page.screenshot({ path: '.cache/account-mobile.png', fullPage: true })
  await page.getByRole('link', { name: '用户组' }).click()
  await expect(page.getByText('社区成员')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
test('本地预览可直接访问示例账号、注册和关联服务，写入无效且不回源', async ({ page, baseURL }) => {
  const external = []
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === baseURL) return route.continue()
    external.push(url.host)
    await route.abort()
  })
  await page.goto('/__preview/')
  await page.getByRole('link', { name: '公开注册' }).click()
  await expect(page.getByLabel('电子邮箱')).toBeVisible()
  await page.getByLabel('电子邮箱').fill('test@example.org')
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await expect(page.getByText(/本机仅供预览/)).toBeVisible()
  await page.goto('/__preview/internal')
  await expect(page.getByLabel('认领原账号')).toBeVisible()
  await page.goto('/__preview/account')
  await expect(page.getByRole('link', { name: '个人资料' })).toHaveClass(/selected/)
  await page.getByRole('link', { name: '关联服务' }).click()
  await expect(page.getByText('Discord', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '登录会话' }).click()
  await expect(page.getByText('当前设备')).toBeVisible()
  await page.goto('/__preview/login')
  await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
  expect(external).toEqual([])
})
