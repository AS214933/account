import { test, expect, redirect, prompt, field, click, type, heading } from './fixtures.mjs'

test('只有已配置的本站邮箱验证器才显示绑定入口，不预取或重复绑定', async ({ page, ak }) => {
  await ak.signIn()
  const id = '01234567-89ab-4cde-8fab-0123456789ab'
  const configure = '/flows/-/configure/' + id + '/'
  const stage = { object_uid: id, component: 'ak-user-settings-authenticator-email' }
  const devices = [
    { type: 'authentik_stages_authenticator_webauthn.WebAuthnDevice', pk: '12', name: '密钥' }
  ]
  let configureRequests = 0
  await page.route('**/api/v3/authenticators/all/**', (r) => r.fulfill({ json: devices }))
  await page.route('**/api/v3/stages/all/user_settings/**', (r) =>
    r.fulfill({
      json: [
        { ...stage, configure_url: 'https://outside.example.org/' },
        { ...stage, configure_url: '/flows/-/cancel/' },
        { ...stage, configure_url: configure }
      ]
    })
  )
  await page.route('**/flows/-/configure/**', (r) => {
    configureRequests++
    return r.fulfill({ body: 'Started' })
  })
  await page.goto('/account/mfa')
  const setup = page.getByRole('link', { name: '设置邮箱验证码' })
  await expect(setup).toHaveAttribute('href', configure)
  expect(configureRequests).toBe(0)
  devices.push({ type: 'authentik_stages_authenticator_email.EmailDevice', pk: '42', name: '邮箱设备' })
  await page.reload()
  await expect(page.getByText('邮箱设备')).toBeVisible()
  await expect(setup).toHaveCount(0)
  expect(configureRequests).toBe(0)
})

test('配置邮箱时继续源站计划，换线路后可提交验证码并返回双重验证', async ({ page, ak }) => {
  await ak.signIn()
  ak.me.is_superuser = false
  const id = '01234567-89ab-4cde-8fab-0123456789ab'
  const configure = '/flows/-/configure/' + id + '/'
  const stage = {
    object_uid: id,
    component: 'ak-user-settings-authenticator-email',
    configure_url: configure
  }
  const setup = {
    component: 'ak-stage-authenticator-email',
    email: 'ha**@example.org',
    email_required: false
  }
  const saved = { type: 'authentik_stages_authenticator_email.EmailDevice', pk: 1, confirmed: true }
  await page.route('**/api/v3/authenticators/all/**', (r) =>
    r.fulfill({ json: ak.posts.length === 2 ? [saved] : [] })
  )
  await page.route('**/api/v3/stages/all/user_settings/**', (r) => r.fulfill({ json: [stage] }))
  await page.route('**/flows/-/configure/**', (r) =>
    r.fulfill({
      status: 302,
      headers: { location: '/if/flow/h11-email-mfa-setup/?inspector=available' }
    })
  )
  ak.enqueue(
    setup,
    { ...setup, response_errors: { code: [{ string: '验证码错误' }] } },
    redirect('/if/user/')
  )
  await page.goto('/account/mfa')
  await page.getByRole('link', { name: '设置邮箱验证码' }).click()
  await heading(page, '设置邮箱验证码')
  await expect(page.getByRole('link', { name: '返回双重验证' })).toHaveAttribute('href', '/account/mfa')
  await expect(page.getByLabel('邮箱验证码')).toHaveAttribute('autocomplete', 'one-time-code')
  expect(ak.reads.map((r) => r.slug)).toEqual(['h11-email-mfa-setup'])
  expect(ak.cancels).toBe(0)
  expect(ak.posts).toHaveLength(0)
  await ak.switchEdge('esa')
  await type(page, '邮箱验证码', '123456')
  await click(page, '验证并绑定')
  await expect(page.getByRole('alert')).toContainText('验证码错误')
  await expect(page.getByLabel('邮箱验证码')).toHaveValue('')
  await type(page, '邮箱验证码', '000024')
  await click(page, '验证并绑定')
  await heading(page, '更改已保存')
  await page.getByRole('link', { name: '返回双重验证' }).click()
  await expect(page).toHaveURL(/\/account\/mfa$/)
  expect(ak.posts.map((r) => r.body)).toEqual(
    ['123456', '000024'].map((code) => ({ component: setup.component, code }))
  )
  expect(ak.cancels).toBe(0)
  expect(ak.external).toEqual([])
})

test('被源站跳过或只保存了未确认设备的邮箱设置不会误报成功', async ({ page, ak }) => {
  await ak.signIn()
  await page.route('**/api/v3/authenticators/all/**', (r) =>
    r.fulfill({
      json: [
        { type: 'authentik_stages_authenticator_email.EmailDevice', pk: 1, confirmed: false },
        { type: 'authentik_stages_authenticator_totp.TOTPDevice', pk: 2, confirmed: true }
      ]
    })
  )
  ak.enqueue(redirect())
  await page.goto('/if/flow/h11-email-mfa-setup/')
  await expect(page.getByRole('alert')).toContainText('未能确认邮箱验证器已绑定')
  await expect(page.getByText('更改已保存')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '返回双重验证' })).toHaveAttribute('href', '/account/mfa')
  expect(ak.posts).toHaveLength(0)
})

test('邮箱验证器缺少账号地址时只提供验证主邮箱的入口', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue({ component: 'ak-stage-authenticator-email', email_required: true })
  await page.goto('/if/flow/h11-email-mfa-setup/')
  await expect(page.getByRole('link', { name: '验证邮箱' })).toHaveAttribute('href', '/account/email')
  await expect(page.locator('input')).toHaveCount(0)
  expect(ak.posts).toHaveLength(0)
})

const profile = prompt(
  field('name', 'text', '昵称', { initial_value: '春日' }),
  field('h11_picture', 'file', '头像', { required: false, order: 2 }),
  field('h11_remove', 'checkbox', '恢复默认头像', { required: false, order: 3 }),
  field('h11_contact_mail', 'static', '电子邮箱', {
    initial_value: '<strong>当前邮箱</strong>',
    required: false,
    order: 4
  })
)
test('个人照片通过既有资料流程保存，拒绝错误格式，预览后只发送处理过的图片', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(profile, redirect())
  await page.goto('/account/avatar')
  await type(page, '昵称', '新昵称')
  const file = page.locator('input[type=file]')
  await file.setInputFiles({
    name: 'invalid.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>')
  })
  await expect(page.getByRole('alert')).toContainText('PNG')
  await click(page, '保存更改')
  expect(ak.posts).toHaveLength(0)
  await file.setInputFiles('public/h11/brand/favicon-light.png')
  await expect(page.getByAltText('照片预览')).toBeVisible()
  await click(page, '保存更改')
  await heading(page, '更改已保存')
  expect(ak.posts[0].slug).toBe('h11-user-settings')
  expect(ak.posts[0].body.h11_picture).toMatch(/^data:image\/webp;base64,/)
  expect(ak.posts[0].body.name).toBe('新昵称')
  expect(ak.posts[0].body.h11_remove).toBe(false)
  expect(ak.posts[0].body.h11_contact_mail).toBeUndefined()
})
test('恢复默认头像不传空文件', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(profile, redirect())
  await page.goto('/account/profile/edit')
  await page.getByLabel('恢复默认头像').check()
  await click(page, '保存更改')
  await heading(page, '更改已保存')
  expect(ak.posts[0].body.h11_picture).toBeUndefined()
  expect(ak.posts[0].body.h11_remove).toBe(true)
})
test('手机号验证与解绑均走原流程', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(
    prompt(field('h11_phone', 'text', '手机号')),
    prompt(field('h11_phone_code', 'text', '手机验证码')),
    redirect(),
    prompt(field('h11_remove_phone', 'checkbox', '确认解除手机号绑定', { required: false })),
    redirect()
  )
  await page.goto('/account/phone')
  await type(page, '手机号', '+12025550123')
  await click(page, '发送验证码')
  await type(page, '手机验证码', '002468')
  await click(page, '确认更改')
  await heading(page, '更改已保存')
  await page.goto('/account/phone/unlink')
  await click(page, '确认解绑')
  expect(ak.posts.length).toBe(2)
  await page.getByRole('checkbox').check()
  await click(page, '确认解绑')
  await heading(page, '更改已保存')
  expect(ak.posts[0].slug).toBe('h11-phone-setup')
  expect(ak.posts[1].body.h11_phone_code).toBe('002468')
  expect(ak.posts[2].slug).toBe('h11-phone-unlink')
})

test('管理员只看到自己的会话，当前会话无法在列表里删除，撤销有确认', async ({ page, ak }) => {
  await ak.signIn()
  const records = [
    { uuid: 'abc1', user: 23, current: true, last_ip: '192.0.2.1' },
    { uuid: 'abc2', user: 23, current: false, last_ip: '192.0.2.2' },
    { uuid: 'abc3', user: 99, current: false, last_ip: '192.0.2.3' },
    { uuid: 'abc4', current: false, last_ip: '192.0.2.4' }
  ]
  let username, revoked
  await page.route('**/api/v3/core/authenticated_sessions/**', async (r) => {
    const req = r.request(),
      url = new URL(req.url())
    if (req.method() === 'DELETE') {
      revoked = url.pathname
      records.splice(1, 1)
      return r.fulfill({ status: 204 })
    }
    username = url.searchParams.get('user__username')
    return r.fulfill({ json: { results: records } })
  })
  await page.goto('/account/sessions')
  await expect(page.getByText('当前设备')).toBeVisible()
  expect(username).toBe('haru')
  await expect(page.getByText('192.0.2.3')).toHaveCount(0)
  await expect(page.getByText('192.0.2.4')).toHaveCount(0)
  await click(page, '结束会话')
  await click(page, '取消')
  expect(revoked).toBeUndefined()
  await click(page, '结束会话')
  await click(page, '确认结束')
  await expect(page.getByText('该会话已结束。')).toBeVisible()
  expect(revoked).toBe('/api/v3/core/authenticated_sessions/abc2/')
})

test('关联来源依权限展示，隐藏内部来源和不需要的服务，解除后可重新关联', async ({ page, ak }) => {
  await ak.signIn()
  let owner, removed
  const mine = { pk: 81, user: 23, source_obj: { name: 'Google', slug: 'google' } }
  const other = { pk: 82, user: 7, source_obj: { name: '其他账号', slug: 'google' } }
  await page.route('**/api/v3/sources/user_connections/all/**', (r) => {
    const req = r.request(),
      url = new URL(req.url())
    if (req.method() === 'DELETE') {
      removed = url.pathname
      return r.fulfill({ status: 204 })
    }
    owner = url.searchParams.get('user')
    return r.fulfill({ json: { results: removed ? [] : [mine, other] } })
  })
  await page.route('**/api/v3/sources/all/user_settings/', (r) =>
    r.fulfill({
      json: [
        ...['google', 'discord', 'h11-origami', 'github'].map((slug) => ({
          object_uid: slug,
          title: slug,
          configure_url: '/source/oauth/login/' + slug + '/'
        })),
        {
          component: 'ak-user-settings-source-telegram',
          object_uid: 'telegram',
          title: 'Telegram',
          configure_url: 'bot_username=demo'
        }
      ]
    })
  )
  await page.goto('/account/connected')
  await expect(page.getByText('已关联', { exact: true })).toBeVisible()
  expect(owner).toBe('23')
  await expect(page.getByText('其他账号')).toHaveCount(0)
  await expect(page.getByText('h11-origami')).toHaveCount(0)
  await expect(page.getByText('github')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '关联', exact: true })).toHaveCount(2)
  await click(page, '解除关联')
  await click(page, '确认解除')
  await expect(page.getByText('已解除关联。')).toBeVisible()
  expect(removed).toBe('/api/v3/sources/user_connections/all/81/')
  await expect(page.getByRole('link', { name: '关联', exact: true })).toHaveCount(3)
  await page.goto('/if/user/settings/sources')
  await expect(page).toHaveURL(/\/account\/connected$/)
})
test('应用列表支持分组和搜索，过滤不可启动或隐藏的记录', async ({ page, ak }) => {
  await ak.signIn()
  await page.route('**/api/v3/core/applications/**', (r) =>
    r.fulfill({
      json: {
        results: [
          {
            pk: 'a',
            name: '星图',
            group: '社区',
            launch_url: 'https://app.example.org/',
            open_in_new_tab: true
          },
          { pk: 'b', name: '工作台', group: '内部', launch_url: '/application/launch/demo/' },
          { pk: 'c', name: '隐藏服务', meta_hide: true, launch_url: 'https://hidden.example.org/' },
          { pk: 'd', name: '无效地址', launch_url: 'javascript:alert(1)' }
        ]
      }
    })
  )
  await page.goto('/account/applications')
  await expect(page.getByText('星图')).toBeVisible()
  await expect(page.locator('.app-item')).toHaveCount(2)
  await page.getByRole('searchbox').fill('工作台')
  await expect(page.locator('.app-item')).toHaveCount(1)
  await expect(page.locator('.app-item')).toHaveAttribute('href', /\/application\/launch\/demo\//)
})

test('验证器应用、本地二维码与恢复码需要明确确认', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(
    {
      component: 'ak-stage-authenticator-totp',
      config_url: 'otpauth://totp/Fixture?secret=EXAMPLE&issuer=fixture'
    },
    redirect(),
    { component: 'ak-stage-authenticator-static', codes: ['sample-1', 'sample-2'] },
    redirect()
  )
  await page.goto('/account/mfa/totp')
  await expect(page.getByAltText('验证器设置二维码')).toHaveAttribute('src', /^data:image\/png/)
  await type(page, '动态验证码', '123456')
  await click(page, '验证并保存')
  await heading(page, '更改已保存')
  await page.goto('/account/mfa/codes')
  await expect(page.getByText('sample-1')).toBeVisible()
  await expect(page.getByRole('button', { name: '完成设置' })).toBeDisabled()
  await page.getByRole('checkbox').check()
  await click(page, '完成设置')
  await heading(page, '更改已保存')
  expect(ak.posts[0].body.code).toBe('123456')
  expect(ak.posts[1].body).toEqual({ component: 'ak-stage-authenticator-static' })
  expect(ak.external).toEqual([])
})
test('删除验证器按类型定位，短信设备只允许通过手机解绑流程操作', async ({ page, ak }) => {
  await ak.signIn()
  let removed
  await page.route('**/api/v3/authenticators/**', (r) => {
    if (r.request().method() === 'DELETE') {
      removed = new URL(r.request().url()).pathname
      return r.fulfill({ status: 204 })
    }
    const records = [{ type: 'authentik_stages_authenticator_sms.SMSDevice', pk: 9, name: '短信' }]
    if (!removed)
      records.push({
        type: 'authentik_stages_authenticator_webauthn.WebAuthnDevice',
        pk: 9,
        name: '密钥'
      })
    return r.fulfill({ json: records })
  })
  await page.goto('/account/mfa')
  await expect(page.getByRole('link', { name: '解绑手机' })).toHaveAttribute(
    'href',
    '/account/phone/unlink'
  )
  await click(page, '移除')
  await click(page, '确认移除')
  await expect(page.getByText('已移除验证方式。')).toBeVisible()
  expect(removed).toBe('/api/v3/authenticators/webauthn/9/')
})
