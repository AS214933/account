import {
  test,
  expect,
  identify,
  password,
  signed,
  validation,
  click,
  type,
  heading
} from './fixtures.mjs'

const loginStage = { component: 'ak-stage-user-login' }
const options = {
  challenge: Buffer.from('local-challenge').toString('base64url'),
  rpId: 'localhost',
  userVerification: 'required',
  allowCredentials: []
}
const withPasskey = { ...identify, passkey_challenge: options, enable_remember_me: false }
const remember = (page) => page.getByRole('checkbox', { name: '记住会话' })
const identity = (page) => page.getByLabel('用户名或邮箱')

test('记住会话在窄屏上能用标签和键盘切换，高对比度下保留原生控件', async ({ page, ak }) => {
  ak.enqueue(identify)
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/login')
  const box = remember(page)
  await expect(box).toHaveAccessibleName('记住会话')
  await expect(box).toHaveAccessibleDescription('30 天 · 仅限个人设备')
  await expect(box).not.toBeChecked()
  await expect(identity(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(box).toBeFocused()
  await page.keyboard.press('Space')
  await expect(box).toBeChecked()
  const label = page.getByText('记住会话', { exact: true })
  const bounds = await label.boundingBox()
  expect(bounds.height).toBeGreaterThanOrEqual(44)
  await label.click()
  await expect(box).not.toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(box).not.toHaveCSS('appearance', 'none')
  await box.check()
  await expect(box).toBeChecked()
  expect(ak.posts).toHaveLength(0)
})

test('源站要求绑定邮箱时，只向当前阶段提交验证码，地址由源站决定', async ({ page, ak }) => {
  const setup = {
    component: 'ak-stage-authenticator-email',
    email: 'ha**@example.org',
    email_required: false
  }
  ak.enqueue(setup, { ...setup, response_errors: { code: [{ string: '验证码错误' }] } }, signed)
  await page.goto('/login')
  await heading(page, '设置邮箱验证码')
  await expect(page.getByText(/ha\*\*@example.org/)).toBeVisible()
  await expect(page.locator('input[type=email]')).toHaveCount(0)
  expect(ak.posts).toHaveLength(0)
  await type(page, '邮箱验证码', '123456')
  await click(page, '验证并绑定')
  await expect(page.getByRole('alert')).toContainText('验证码错误')
  await type(page, '邮箱验证码', '000031')
  await click(page, '验证并绑定')
  await heading(page, '个人资料')
  expect(ak.posts.map((p) => p.body)).toEqual(
    ['123456', '000031'].map((code) => ({ component: setup.component, code }))
  )
})

// Simulate a password manager that may still return a result after cancellation.
// The separate virtual-authenticator test exercises the browser's actual WebAuthn stack.
async function passwordManager(page, mode = 'enabled') {
  await page.addInitScript((mode) => {
    window.attempts = []
    PublicKeyCredential.isConditionalMediationAvailable = async () => {
      if (mode === 'slow')
        return new Promise((resolve) => {
          window.detect = resolve
        })
      return mode !== 'unsupported'
    }
    const data = (text) => new TextEncoder().encode(text).buffer
    navigator.credentials.get = ({ mediation, signal, publicKey }) =>
      new Promise((resolve, reject) => {
        const entry = {
          mediation,
          challenge: new TextDecoder().decode(publicKey.challenge),
          rpId: publicKey.rpId,
          uv: publicKey.userVerification,
          allowed: publicKey.allowCredentials,
          field: document.querySelector('#identity')?.autocomplete,
          aborted: false,
          use() {
            resolve({
              id: 'aWQ',
              rawId: data('id'),
              type: 'public-key',
              response: {
                authenticatorData: data('auth'),
                clientDataJSON: data('data'),
                signature: data('sig'),
                userHandle: data('user')
              },
              getClientExtensionResults: () => ({})
            })
          },
          cancel() {
            reject(new DOMException('Dismissed', 'NotAllowedError'))
          }
        }
        signal.addEventListener('abort', () => {
          entry.aborted = true
        })
        window.attempts.push(entry)
      })
  }, mode)
}

test('输入框允许密码管理器选择 Passkey，保留应用回调，只在会话阶段提交记住选项', async ({
  page,
  ak
}) => {
  await passwordManager(page)
  const query = 'next=%2Fapplication%2Fo%2Fauthorize%2F%3Fstate%3Dx%252By&state=z%2Bw'
  ak.enqueue(withPasskey, loginStage, signed)
  await page.goto('/if/flow/default-authentication-flow/?' + query)
  await expect(identity(page)).toHaveAttribute('autocomplete', 'username webauthn')
  await expect(remember(page)).not.toBeChecked()
  await remember(page).check()
  await identity(page).click()
  await identity(page).fill('ignored')
  expect(ak.posts).toHaveLength(0)
  await expect.poll(() => page.evaluate(() => window.attempts.length)).toBe(1)
  expect(await page.evaluate(() => JSON.parse(JSON.stringify(window.attempts[0])))).toEqual({
    mediation: 'conditional',
    challenge: 'local-challenge',
    rpId: 'localhost',
    uv: 'required',
    allowed: [],
    field: 'username webauthn',
    aborted: false
  })
  await page.evaluate(() => window.attempts[0].use())
  await heading(page, '个人资料')
  expect(ak.posts.map((p) => p.query)).toEqual([query, query])
  expect(ak.posts[0].body).toEqual({
    component: 'ak-stage-identification',
    passkey: {
      id: 'aWQ',
      rawId: 'aWQ',
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        authenticatorData: 'YXV0aA',
        clientDataJSON: 'ZGF0YQ',
        signature: 'c2ln',
        userHandle: 'dXNlcg'
      }
    }
  })
  expect(ak.posts[1].body).toEqual({ ...loginStage, remember_me: true })
  expect(ak.cancels).toBe(0)
  await expect(page.getByText(/默认时长/)).toHaveCount(0)
})

test('密码提交取消自动填充，迟到的 Passkey 无法替换密码或邮箱验证，勾选状态跨阶段保留', async ({
  page,
  ak
}) => {
  await passwordManager(page)
  const mfa = validation('webauthn', 'totp', 'email')
  ak.enqueue(withPasskey, password, mfa, mfa, loginStage, signed)
  await page.goto('/login')
  await expect.poll(() => page.evaluate(() => window.attempts.length)).toBe(1)
  await remember(page).check()
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await heading(page, '输入密码')
  expect(await page.evaluate(() => window.attempts[0].aborted)).toBe(true)
  await page.evaluate(() => window.attempts[0].use())
  await expect(remember(page)).toBeChecked()
  await type(page, '密码', 'test-only')
  await click(page, '登录')
  await expect(remember(page)).toHaveCount(0)
  await expect(page.getByText('通行密钥或安全密钥')).toBeVisible()
  await expect(page.getByText('身份验证器应用')).toBeVisible()
  await click(page, '邮箱验证码')
  await click(page, '发送验证码')
  await type(page, '邮箱验证码', '008899')
  await click(page, '验证')
  await heading(page, '个人资料')
  expect(ak.posts.map((p) => p.body)).toEqual([
    { component: identify.component, uid_field: 'haru' },
    { component: password.component, password: 'test-only' },
    { component: mfa.component, selected_challenge: mfa.device_challenges[2] },
    { component: mfa.component, code: '008899' },
    { ...loginStage, remember_me: true }
  ])
})

test('不支持自动填充时保留密码和手动通行密钥，未启用延期时不伪造会话提交', async ({ page, ak }) => {
  await passwordManager(page, 'unsupported')
  ak.enqueue(withPasskey, signed)
  await page.goto('/login')
  await expect(identity(page)).toHaveAttribute('autocomplete', 'username')
  await expect(page.getByRole('link', { name: '使用通行密钥' })).toHaveAttribute(
    'href',
    '/login/passkey'
  )
  await remember(page).check()
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await heading(page, '个人资料')
  await expect(page.getByRole('status').filter({ hasText: '默认时长' })).toBeVisible()
  expect(ak.posts).toHaveLength(1)
  expect(await page.evaluate(() => window.attempts.length)).toBe(0)
})

test('取消自动填充不会影响密码登录，切换账号清除记住选项', async ({ page, ak }) => {
  await passwordManager(page)
  ak.enqueue(withPasskey, password, { ...withPasskey, password_fields: true }, loginStage, signed)
  await page.goto('/login')
  await expect.poll(() => page.evaluate(() => window.attempts.length)).toBe(1)
  await page.evaluate(() => window.attempts[0].cancel())
  await expect(page.getByRole('alert')).toHaveCount(0)
  await remember(page).check()
  await type(page, '用户名或邮箱', 'one')
  await click(page)
  await click(page, '切换账号')
  await expect(remember(page)).not.toBeChecked()
  await expect(page.locator('#password')).toHaveAttribute('autocomplete', 'current-password webauthn')
  await type(page, '用户名或邮箱', 'two')
  await type(page, '密码', 'second-user')
  await click(page, '登录')
  await heading(page, '个人资料')
  expect(ak.posts.at(-1).body).toEqual({ ...loginStage, remember_me: false })
})

test('检测能力期间提交用户名，浏览器稍后答复也不能开启旧请求', async ({ page, ak }) => {
  await passwordManager(page, 'slow')
  ak.enqueue(withPasskey, password)
  await page.goto('/login')
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await heading(page, '输入密码')
  await page.evaluate(() => window.detect(true))
  await expect(page.locator('#password')).toHaveAttribute('autocomplete', 'current-password')
  expect(await page.evaluate(() => window.attempts.length)).toBe(0)
})

test('另一个标签接管验证后取消自动填充，无过期提交', async ({ page, ak }) => {
  await passwordManager(page)
  ak.enqueue(withPasskey)
  await page.goto('/login')
  await expect.poll(() => page.evaluate(() => window.attempts.length)).toBe(1)
  await page.evaluate(() => {
    const channel = new BroadcastChannel('h11.flow')
    channel.postMessage('started')
    channel.close()
  })
  await heading(page, '请在另一个标签页继续')
  expect(await page.evaluate(() => window.attempts[0].aborted)).toBe(true)
  await page.evaluate(() => window.attempts[0].use())
  expect(ak.posts).toHaveLength(0)
})

test('恢复中的会话和重复下发的会话步骤都需要主动选择，不会循环提交', async ({ page, ak }) => {
  ak.enqueue(identify, loginStage, loginStage, signed)
  await page.goto('/login')
  await remember(page).check()
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await click(page, '仅本次登录')
  await heading(page, '个人资料')
  expect(ak.posts.map((p) => p.body.remember_me)).toEqual([undefined, true, false])
  ak.enqueue(loginStage, signed)
  await page.goto('/if/flow/default-authentication-flow/?remember_me=true')
  await heading(page, '保持登录状态？')
  expect(ak.posts).toHaveLength(3)
  await click(page, '记住会话')
  await heading(page, '个人资料')
  expect(ak.posts.at(-1).body.remember_me).toBe(true)
})

test('找回密码不启动密码管理器的登录请求，也不显示记住会话', async ({ page, ak }) => {
  await passwordManager(page)
  ak.enqueue(withPasskey)
  await page.goto('/recover/sms')
  await expect(identity(page)).toHaveAttribute('autocomplete', 'username')
  await expect(remember(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.attempts.length)).toBe(0)
})
