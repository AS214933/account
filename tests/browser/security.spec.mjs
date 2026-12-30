import {
  test,
  expect,
  identify,
  redirect,
  signed,
  validation,
  heading,
  click,
  type,
  prompt,
  field,
  passwordPrompt
} from './fixtures.mjs'
import { readFile } from 'node:fs/promises'

test('在短信和邮箱间切换可使用已发送的码，每台设备单独倒计时', async ({ page, ak }) => {
  const options = validation('sms', 'email')
  ak.enqueue(options, options, options, signed)
  await page.goto('/login')
  await click(page, '短信验证码')
  await click(page, '发送验证码')
  await type(page, '短信验证码', '999999')
  await click(page, '换一种方式')
  await click(page, '邮箱验证码')
  await click(page, '发送验证码')
  await expect(page.getByLabel('邮箱验证码')).toHaveValue('')
  await click(page, '换一种方式')
  await click(page, '短信验证码')
  await expect(page.getByLabel('短信验证码')).toHaveValue('')
  await expect(page.getByRole('button', { name: /秒后重新发送/ })).toBeDisabled()
  await type(page, '短信验证码', '000005')
  await click(page, '验证')
  await heading(page, '个人资料')
  expect(ak.posts.map((p) => p.body.selected_challenge?.device_class || p.body.code)).toEqual([
    'sms',
    'email',
    '000005'
  ])
})
test('匿名访问敏感设置时先登录，登录后只执行原目标的设置流程', async ({ page, ak }) => {
  ak.enqueue(identify, signed, prompt(field('h11_new_address', 'email', '新邮箱地址')))
  await page.goto('/account/email')
  await type(page, '用户名或邮箱', 'haru')
  expect(ak.reads.map((r) => r.slug)).toEqual(['default-authentication-flow'])
  await click(page)
  await expect(page.getByLabel('新邮箱地址')).toBeVisible()
  expect(ak.reads.map((r) => r.slug)).toEqual(['default-authentication-flow', 'h11-email-change'])
})

test('浏览器虚拟验证器可以创建通行密钥并响应登录挑战', async ({ page, context, ak }) => {
  // One test spans two full navigations, native credential creation and authentication.
  test.slow()
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true
    }
  })
  await ak.signIn()
  const token = Buffer.from('local-only-fixture-browser-challenge').toString('base64url')
  const rpId = 'localhost'
  const reg = {
    challenge: token,
    rp: { id: rpId, name: 'Local fixture' },
    user: { id: Buffer.from('local-user').toString('base64url'), name: 'haru', displayName: '春日' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required', residentKey: 'required' },
    timeout: 10000,
    attestation: 'none'
  }
  // Use the test server's localhost alias for the WebAuthn RP suffix rule.
  await context.addCookies([
    { url: 'http://localhost:4181', name: 'authentik_csrf', value: 'csrf-fixture' },
    { url: 'http://localhost:4181', name: 'authentik_session', value: 'session-fixture', httpOnly: true }
  ])
  try {
    ak.enqueue({ component: 'ak-stage-authenticator-webauthn', registration: reg }, redirect())
    await page.goto('http://localhost:4181/account/mfa/passkey')
    await click(page, '创建通行密钥')
    await heading(page, '更改已保存')
    const created = ak.posts[0].body.response
    expect(created.type).toBe('public-key')
    expect(created.response.attestationObject).toBeTruthy()
    const challenge = validation('webauthn')
    challenge.device_challenges[0].challenge = {
      challenge: token,
      rpId,
      userVerification: 'required',
      allowCredentials: [{ id: created.id, type: 'public-key' }],
      timeout: 10000
    }
    ak.me = null
    ak.enqueue(identify, challenge, { component: 'ak-stage-user-login' }, signed)
    await page.goto('http://localhost:4181/login')
    await page.getByRole('checkbox', { name: '记住会话' }).check()
    await page.getByRole('link', { name: '使用通行密钥' }).click()
    await expect(page).toHaveURL('http://localhost:4181/login/passkey')
    await expect(page.getByRole('link', { name: '使用密码登录', exact: true })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: '记住会话' })).toBeChecked()
    await click(page, '验证通行密钥')
    await heading(page, '个人资料')
    expect(ak.posts[1].slug).toBe('h11-passkey-login')
    expect(ak.posts[1].body.webauthn.id).toBe(created.id)
    expect(ak.posts[1].body.webauthn.response.authenticatorData).toBeTruthy()
    expect(ak.posts[2].body).toEqual({ component: 'ak-stage-user-login', remember_me: true })
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId })
    await cdp.send('WebAuthn.disable')
  }
})

test('邮件找回功能开关与编译时设置一致，并验证激活前不发送请求', async ({ page, ak }) => {
  const enabled = JSON.parse(await readFile('release/routes.json', 'utf8')).features.emailRecovery
  await page.goto('/recover')
  if (!enabled) {
    await expect(page.getByText('邮箱找回暂未开放')).toBeVisible()
    await page.goto('/recover/email')
    await heading(page, '邮箱找回暂未开放')
    expect(ak.reads).toHaveLength(0)
    return
  }
  ak.enqueue(identify, { component: 'ak-stage-email' }, passwordPrompt, redirect())
  await page.getByRole('link', { name: '电子邮箱' }).click()
  await type(page, '用户名或邮箱', 'haru@example.org')
  await click(page)
  await heading(page, '请查收邮件')
  await page.goto('/if/flow/h11-email-recovery/?flow_token=fixture')
  await heading(page, '确认邮件链接')
  expect(ak.reads).toHaveLength(1)
  await click(page, '验证并继续')
  await type(page, '新密码', 'Fixture-472-Only')
  await type(page, '确认密码', 'Fixture-472-Only')
  await click(page)
  await heading(page, '密码已重设')
  expect(ak.cancels).toBe(1)
  expect(ak.posts.every((r) => r.slug === 'h11-email-recovery')).toBe(true)
})

test('无有效会话的终态不会进入个人中心，API 失败可重试', async ({ page, ak }) => {
  ak.enqueue({ status: 503, json: { detail: 'test' } }, identify, redirect())
  await page.goto('/login')
  await expect(page.getByRole('alert')).toContainText('暂时不可用')
  await click(page, '重试')
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await expect(page.getByRole('alert')).toContainText('有效登录会话')
  await expect(page).toHaveURL(/\/login$/)
})
test('登录内嵌 Turnstile 按需加载且没有有效令牌不可继续', async ({ page, ak }) => {
  const provider = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
  let loads = 0
  await page.route(provider + '*', async (r) => {
    loads++
    return r.fulfill({
      contentType: 'text/javascript',
      body: 'window.turnstile={render:(el,opts)=>{const b=document.createElement("button");b.type="button";b.textContent="本地验证码模拟";b.onclick=()=>opts.callback("mock-only");el.append(b);return 1},remove:()=>{}}'
    })
  })
  ak.enqueue(
    { ...identify, captcha_stage: { site_key: 'mock', js_url: provider, interactive: true } },
    signed
  )
  await page.goto('/login')
  await type(page, '用户名或邮箱', 'haru')
  await expect(page.getByRole('button', { name: '继续', exact: true })).toBeDisabled()
  await click(page, '本地验证码模拟')
  await click(page)
  await heading(page, '个人资料')
  expect(loads).toBe(1)
  expect(ak.posts[0].body.captcha_token).toBe('mock-only')
})
test('未知安全验证不会加载未批准脚本或自动跳过，提供原版入口', async ({ page, ak }) => {
  ak.enqueue({
    component: 'ak-stage-captcha',
    js_url: 'https://unknown.example.org/sdk.js',
    site_key: 'mock'
  })
  await page.goto('/if/flow/default-authentication-flow/?next=%2Fapp%2F')
  await expect(page.getByRole('alert')).toContainText('原版界面')
  await expect(page.getByRole('link', { name: '使用原版界面' })).toHaveAttribute('href', /h11_native=1/)
  expect(ak.posts).toHaveLength(0)
  expect(ak.external).toEqual([])
})
test('密码更改流程与客户端密码一致性检查', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(passwordPrompt, redirect())
  await page.goto('/account/password')
  await type(page, '新密码', 'password-for-test')
  await type(page, '确认密码', 'password-for-test')
  await click(page, '保存更改')
  await heading(page, '更改已保存')
  expect(ak.posts[0].slug).toBe('default-password-change')
})
test('单独登录时邮箱与手机验证码选择分开提交，恢复码允许字母', async ({ page, ak }) => {
  const methods = validation('email', 'static')
  ak.enqueue(methods, methods, signed)
  await page.goto('/login')
  await click(page, '邮箱验证码')
  await click(page, '发送验证码')
  await expect(page.getByLabel('邮箱验证码')).toBeVisible()
  await click(page, '换一种方式')
  await click(page, '恢复码')
  await type(page, '恢复码', 'ABCDEF-123')
  await click(page, '验证')
  await heading(page, '个人资料')
  expect(ak.posts[1].body.code).toBe('ABCDEF-123')
})
test('内部注册的独立拒绝提示不能跳过', async ({ page, ak }) => {
  ak.enqueue(prompt(field('h11_internal_eu_checkbox', 'checkbox', '我已阅读欧盟地区的隐私告知')), {
    component: 'ak-stage-access-denied',
    error_message: '此入口仅适用于符合条件的用户。'
  })
  await page.goto('/register/internal')
  await click(page)
  expect(ak.posts).toHaveLength(0)
  await page.getByRole('checkbox').check()
  await click(page)
  await heading(page, '无法继续')
  await expect(page.getByRole('button', { name: '继续' })).toHaveCount(0)
})
