import {
  test,
  expect,
  identify,
  password,
  redirect,
  signed,
  prompt,
  field,
  passwordPrompt,
  validation,
  click,
  type,
  heading
} from './fixtures.mjs'

test('用户名登录，连续回车只提交一次，换边缘仍能通过验证', async ({ page, ak }) => {
  ak.enqueue(
    identify,
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 200))
      return password
    },
    validation('totp', 'static'),
    { component: 'ak-stage-user-login' },
    signed
  )
  await page.goto('/login?returnTo=/account/groups')
  await expect(page.getByRole('button', { name: 'github' })).toHaveCount(0)
  await expect(page.getByText('h11-origami')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '创建账号' })).toHaveAttribute(
    'href',
    '/register?returnTo=/account/groups'
  )
  await expect(page.getByRole('link', { name: '内部注册' })).toHaveCount(0)
  await type(page, '用户名或邮箱', 'haru')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await heading(page, '输入密码')
  expect(ak.posts).toHaveLength(1)
  expect(ak.posts[0].body.uid_field).toBe('haru')
  await ak.switchEdge('esa')
  await type(page, '密码', 'fixture-password')
  await click(page, '登录')
  await click(page, '身份验证器应用')
  await type(page, '身份验证器应用', '012345')
  await click(page, '验证')
  await click(page, '仅本次登录')
  await heading(page, '用户组')
  expect(ak.posts[1].headers.cookie).toContain('test_edge=esa')
  expect(ak.posts[2].body.code).toBe('012345')
  expect(ak.posts[3].body.remember_me).toBe(false)
  expect(ak.cancels).toBe(1)
})
test('公开注册按顺序收集邮箱、邀请码、地区同意、两次密码', async ({ page, ak }) => {
  ak.enqueue(
    prompt(field('email', 'email', '电子邮箱')),
    prompt(field('token', 'text', '邀请码')),
    prompt(
      field('h11_public_cn_static', 'static', '须知', {
        required: false,
        initial_value:
          '<span lang="zh-CN">跨境处理说明</span><a href="https://info.example.org/policy">查看政策</a><img src="https://test.example.org/x" onerror="bad()"><script>bad()</script>'
      }),
      field('h11_public_cn_checkbox', 'checkbox', '我单独同意', { initial_value: 'true' })
    ),
    passwordPrompt,
    { component: 'ak-stage-email' }
  )
  await page.goto('/register?invitation=sample')
  await type(page, '电子邮箱', 'haru@example.org')
  await click(page)
  await type(page, '邀请码', 'invite-only-fixture')
  await click(page)
  await heading(page, '隐私与数据处理')
  await expect(page.getByRole('link', { name: '查看政策' })).toHaveAttribute('rel', /noreferrer/)
  await expect(page.locator('.rich img,.rich script')).toHaveCount(0)
  const check = page.getByRole('checkbox')
  await expect(check).not.toBeChecked()
  await click(page)
  expect(ak.posts).toHaveLength(2)
  await check.check()
  await click(page)
  await type(page, '新密码', 'New-Phrase-Fixture-77')
  await type(page, '确认密码', 'wrong')
  await click(page)
  await expect(page.getByRole('alert')).toContainText('两次输入')
  await type(page, '确认密码', 'New-Phrase-Fixture-77')
  await click(page)
  await heading(page, '请查收邮件')
  expect(ak.reads[0].slug).toBe('h11-public-enrollment')
  expect(ak.posts[2].body).toEqual({ component: 'ak-stage-prompt', h11_public_cn_checkbox: true })
  expect(ak.external).toEqual([])
})
test('内部注册支持单选、Origami 中间跳转及只读用户名', async ({ page, ak }) => {
  ak.enqueue(
    prompt(
      field('h11_old_account', 'radio-button-group', '已有账号吗？', {
        choices: [
          { label: '认领原账号', value: 'yes' },
          { label: '没有', value: 'no' }
        ]
      })
    ),
    redirect('https://origami.example.org/authorize', false)
  )
  await page.goto('/register/internal')
  await page.getByLabel('认领原账号').check()
  await click(page)
  await page.waitForURL('https://origami.example.org/authorize')
  expect(ak.posts[0].slug).toBe('h11-internal-enrollment')
  expect(ak.posts[0].body.h11_old_account).toBe('yes')
  ak.enqueue(
    prompt(
      field('h11_claimed', 'text_read_only', '原用户名', { initial_value: 'haru', required: false }),
      field('h11_nickname', 'text', '昵称')
    ),
    { component: 'ak-stage-access-denied', error_message: '当前渠道不符合条件' }
  )
  await page.goto('/if/flow/h11-internal-enrollment/?state=origami')
  await expect(page.getByLabel('原用户名')).toHaveAttribute('readonly', '')
  await type(page, '昵称', '春日')
  await click(page)
  await expect(page.getByText('当前渠道不符合条件')).toBeVisible()
  expect(ak.posts.at(-1).body.h11_claimed).toBe('haru')
  expect(ak.cancels).toBe(1)
})
test('邮件回调只在明确点击后恢复，无预取和重置', async ({ page, ak }) => {
  ak.enqueue(signed)
  const query = 'flow_token=test%2Btoken&state=a%2Fb&next=%2Fapplication%2Fo%2F%3Fkey%3Dx%252By'
  await page.goto('/if/flow/h11-public-enrollment/?' + query)
  await heading(page, '确认邮件链接')
  expect(ak.reads).toHaveLength(0)
  await click(page, '验证并继续')
  await heading(page, '个人资料')
  expect(ak.cancels).toBe(0)
  expect(ak.reads[0].query).toBe(query)
})
test('找回短信只在选择时发送一次，错误验证码可以重新输入', async ({ page, ak }) => {
  const sms = validation('sms')
  ak.enqueue(
    identify,
    sms,
    { ...sms, response_errors: { non_field_errors: [{ string: 'Empty response' }] } },
    { ...sms, response_errors: { code: [{ string: '验证码不正确' }] } },
    passwordPrompt,
    redirect()
  )
  await page.goto('/recover')
  await page.getByRole('link', { name: '手机短信' }).click()
  await type(page, '用户名或邮箱', 'haru')
  await click(page)
  await click(page, '发送验证码')
  await type(page, '短信验证码', '111111')
  await click(page, '验证')
  await expect(page.getByText('验证码不正确')).toBeVisible()
  await type(page, '短信验证码', '222222')
  await click(page, '验证')
  await type(page, '新密码', 'example-only-24')
  await type(page, '确认密码', 'example-only-24')
  await click(page)
  await heading(page, '密码已重设')
  expect(ak.posts.filter((item) => item.body.selected_challenge)).toHaveLength(1)
  expect(ak.posts[1].body.selected_challenge.device_class).toBe('sms')
  expect(ak.posts.every((item) => item.slug === 'h11-sms-recovery')).toBe(true)
})
test('已有邮箱变更按发送和验证两个阶段完成', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(
    prompt(field('h11_new_address', 'email', '新邮箱地址')),
    prompt(
      field('h11_email_sent', 'static', '', { initial_value: '验证码已发出' }),
      field('h11_code', 'text', '新邮箱验证码')
    ),
    redirect()
  )
  await page.goto('/account/email')
  await type(page, '新邮箱地址', 'new@example.org')
  await click(page, '发送验证码')
  await type(page, '新邮箱验证码', '000016')
  await click(page, '确认更改')
  await heading(page, '更改已保存')
  expect(ak.posts[1].body).toEqual({ component: 'ak-stage-prompt', h11_code: '000016' })
  expect(ak.posts[1].slug).toBe('h11-email-change')
})
test('授权必须明确同意，原始 query 与返回状态保留', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(
    {
      component: 'ak-stage-consent',
      header_text: '允许星图访问账号？',
      token: 'fixture-consent',
      permissions: [{ name: '资料', id: 'profile' }],
      additional_permissions: [{ name: '邮箱', id: 'email' }]
    },
    redirect('https://rp.example.org/callback?code=example&state=abc%2Bdef')
  )
  const query = 'client_id=x&state=abc%2Bdef&scope=openid+profile'
  await page.goto('/if/flow/default-provider-authorization-explicit-consent/?' + query)
  await expect(page.getByText('允许星图访问账号？')).toBeVisible()
  await expect(page.getByText('邮箱', { exact: true })).toBeVisible()
  expect(ak.posts).toHaveLength(0)
  await click(page, '同意并继续')
  await page.waitForURL('https://rp.example.org/callback?code=example&state=abc%2Bdef')
  expect(ak.posts[0].body.token).toBe('fixture-consent')
  expect(ak.posts[0].query).toBe(query)
  expect(ak.cancels).toBe(0)
})
test('应用退出释放旧计划并保留账号，单独退出需要用户确认', async ({ page, ak }) => {
  await ak.signIn()
  ak.enqueue(
    {
      component: 'ak-stage-session-end',
      application_name: '演示应用',
      application_launch_url: 'https://rp.example.org/'
    },
    async () => {
      ak.me = null
      return redirect()
    }
  )
  await page.goto('/if/flow/default-provider-invalidation-flow/')
  await heading(page, '已退出应用')
  expect(ak.cancels).toBe(1)
  await page.getByRole('link', { name: '退出 Hyperion 11' }).click()
  await heading(page, '退出登录')
  await click(page, '确认退出')
  await heading(page, '已退出登录')
  expect(ak.cancels).toBe(2)
})
