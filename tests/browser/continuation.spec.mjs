import {
  test,
  expect,
  identify,
  password,
  validation,
  click,
  type,
  heading,
  prompt,
  field
} from './fixtures.mjs'

const continuation =
  'next=%2Fapplication%2Fo%2Fauthorize%2F%3Fclient_id%3Dapp%26state%3Dex%252By&state=a%2Fb%2Bc'
test('第三方登录保留应用的上下文，不把应用回调改写成资料页', async ({ page, ak }) => {
  await page.route('**/source/oauth/login/google/**', (r) =>
    r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<p>模拟登录提供商</p>' })
  )
  ak.enqueue(identify)
  await page.goto('/if/flow/default-authentication-flow/?' + continuation)
  await click(page, 'google')
  await expect(page.getByText('模拟登录提供商')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
  expect(ak.reads[0].query).toBe(continuation)
  expect(ak.cancels).toBe(0)
})
const entry =
  '/if/flow/default-authentication-flow/?' + continuation + '&login_hint=private%40example.org'

test('应用登录转公开注册时保留原始 next，邀请码和登录提示不跨流程', async ({ page, ak }) => {
  ak.enqueue(identify, prompt(field('email', 'email', '电子邮箱')))
  await page.goto(entry + '&invitation=private')
  await page.getByRole('link', { name: '创建账号' }).click()
  await expect(page.getByLabel('电子邮箱')).toBeVisible()
  expect(ak.reads[1].slug).toBe('h11-public-enrollment')
  expect(ak.reads[1].query).toBe(continuation)
  expect(ak.posts).toHaveLength(0)
})
test('应用登录可经密码页进入找回方式选择再转短信，原始回调没有二次编码', async ({ page, ak }) => {
  ak.enqueue(identify, password, identify)
  await page.goto(entry)
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await page.getByRole('link', { name: '忘记密码？' }).click()
  await page.getByRole('link', { name: '手机短信' }).click()
  await heading(page, '短信找回密码')
  await expect(page.getByLabel('用户名或邮箱')).toBeVisible()
  expect(ak.reads[1].query).toBe(continuation)
  expect(ak.reads[1].slug).toBe('h11-sms-recovery')
})
test('短信发送失败时保留重试按钮，不能显示为已送达', async ({ page, ak }) => {
  const sms = validation('sms')
  ak.enqueue(
    sms,
    { ...sms, response_errors: { non_field_errors: [{ string: '短信服务暂时不可用' }] } },
    { ...sms, flow_info: { messages: [{ level: 'error', message: '请稍后再试' }] } },
    sms
  )
  await page.goto('/recover/sms')
  await click(page, '发送验证码')
  await expect(page.getByRole('alert')).toContainText('短信服务暂时不可用')
  await expect(page.getByText('请查收验证码。')).toHaveCount(0)
  await click(page, '发送验证码')
  await expect(page.getByRole('alert')).toContainText('请稍后再试')
  await click(page, '发送验证码')
  await expect(page.getByLabel('短信验证码')).toBeVisible()
  expect(ak.posts).toHaveLength(3)
})
test('同一会话在新标签开始新流程后旧表单停止提交', async ({ page, context, ak }) => {
  ak.enqueue(identify, password)
  await page.goto('/login')
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await type(page, '密码', 'fixture-only')
  const other = await context.newPage()
  try {
    await other.goto('/login')
    await expect(other.getByLabel('用户名或邮箱')).toBeVisible()
    await heading(page, '请在另一个标签页继续')
    await expect(page.locator('input[type="password"]')).toHaveCount(0)
    expect(ak.posts).toHaveLength(1)
  } finally {
    await other.close()
  }
})
test('流程异常只显示请求编号，不显示后台堆栈或内部错误', async ({ page, ak }) => {
  ak.enqueue({
    component: 'ak-stage-flow-error',
    request_id: 'request-11',
    error: 'debug_detail',
    error_message: 'debug_detail',
    traceback: 'debug_detail',
    response_errors: { field: [{ string: 'debug_detail' }] },
    flow_info: { messages: [{ level: 'debug', message: 'debug_detail' }] }
  })
  await page.goto('/login')
  await heading(page, '流程遇到问题')
  await expect(page.getByText('请求编号 request-11')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('debug_detail')
})
test('无法识别的阶段使用原版继续，不自动重启或伪造提交', async ({ page, ak }) => {
  ak.enqueue({ component: 'future-stage' })
  await page.goto(entry)
  const fallback = page.getByRole('link', { name: '继续验证' })
  await expect(fallback).toHaveAttribute('href', entry + '&h11_native=1')
  expect(ak.cancels).toBe(0)
  expect(ak.posts).toHaveLength(0)
})
test('邮件令牌的服务端确认步骤与应用授权分开显示，必须本人提交', async ({ page, ak }) => {
  ak.enqueue(
    {
      component: 'ak-stage-consent',
      header_text: '继续确认此邮箱。',
      permissions: [],
      token: 'fixture-confirm'
    },
    async () => {
      await ak.signIn()
      return { component: 'xak-flow-redirect', to: '/', final_redirect: true }
    }
  )
  await page.goto('/if/flow/h11-public-enrollment/?flow_token=confirm-fixture')
  await click(page, '验证并继续')
  await heading(page, '确认邮箱地址')
  expect(ak.posts).toHaveLength(0)
  await click(page, '确认邮箱并继续')
  await heading(page, '个人资料')
  expect(ak.posts[0].body).toEqual({ component: 'ak-stage-consent', token: 'fixture-confirm' })
})
