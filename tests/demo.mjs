// Used only by tests/preview.mjs. No production module imports this file.
// Read-only fixtures ignore request bodies. There is no account store or password check.
import { flows } from '../shared/portal.ts'

const user = {
  pk: 42,
  name: '林星遥',
  username: 'stella',
  email: 'stella@example.org',
  is_active: true,
  is_superuser: false,
  groups: [
    { pk: 'one', name: 'Hyperion 11 用户' },
    { pk: 'two', name: '社区成员' }
  ]
}
const source = (name, slug, base = '/source/oauth/login/') => ({
  name,
  challenge: {
    component: 'xak-flow-redirect',
    to: base + slug + (slug === 'telegram' ? '/start/' : '/')
  }
})
const login = {
  component: 'ak-stage-identification',
  user_fields: ['username', 'email'],
  password_fields: false,
  passwordless_url: '/if/flow/h11-passkey-login/',
  sources: [
    source('Discord', 'discord'),
    source('Google', 'google'),
    source('Telegram', 'telegram', '/source/telegram/')
  ]
}
const uid = {
  component: 'ak-stage-identification',
  user_fields: ['username', 'email'],
  password_fields: false
}
const field = (field_key, type, label, initial_value = '', required = true) => ({
  field_key,
  type,
  label,
  initial_value,
  required
})
const prompt = (...fields) => ({
  component: 'ak-stage-prompt',
  fields: fields.map((f, i) => ({ ...f, order: i }))
})
const previewOnly = {
  component: 'ak-stage-access-denied',
  error_message: '本机仅供预览，不会验证或保存输入，也不会发送验证码。'
}
const steps = {
  [flows.login]: login,
  [flows.sms]: uid,
  [flows.email]: uid,
  [flows.register]: prompt(field('email', 'email', '电子邮箱')),
  [flows.internal]: prompt({
    ...field('h11_old_account', 'radio-button-group', '你是否有原账号？'),
    choices: [
      { value: 'yes', label: '认领原账号' },
      { value: 'no', label: '没有原账号' }
    ]
  }),
  [flows.settings]: prompt(
    field('name', 'text', '昵称', user.name),
    field('h11_picture', 'file', '头像', '', false),
    field('h11_remove', 'checkbox', '恢复默认头像', '', false),
    field('h11_contact_mail', 'static', '已绑定邮箱', '当前邮箱为 stella@example.org', false)
  ),
  [flows.changeEmail]: prompt(field('h11_new_address', 'email', '新邮箱地址')),
  [flows.phone]: prompt(field('h11_phone', 'text', '手机号')),
  [flows.unlink]: prompt(field('h11_remove_phone', 'checkbox', '确认解除手机号绑定')),
  [flows.passkey]: {
    component: 'ak-stage-authenticator-validate',
    device_challenges: [],
    configuration_stages: [],
    flow_info: { messages: [{ level: 'info', message: '本机预览不调用真实设备。' }] }
  }
}
const collections = {
  '/api/v3/stages/all/user_settings/': [],
  '/api/v3/core/applications/': {
    results: [
      {
        pk: 1,
        name: '星图',
        group: '社区',
        launch_url: '/__preview/',
        meta_description: '浏览社群里的新动态'
      },
      {
        pk: 2,
        name: '文档',
        group: '工作空间',
        launch_url: '/__preview/',
        meta_description: '查看共享文档'
      }
    ]
  },
  '/api/v3/core/authenticated_sessions/': {
    results: [
      {
        uuid: 'aaa1',
        user: 42,
        current: true,
        last_ip: '192.0.2.2',
        last_user_agent: 'Edge · Windows',
        last_used: '2026-12-25T03:06:00Z'
      },
      {
        uuid: 'aaa2',
        user: 42,
        current: false,
        last_ip: '192.0.2.22',
        last_user_agent: 'Safari · iPhone',
        last_used: '2026-12-24T02:20:00Z'
      }
    ]
  },
  '/api/v3/authenticators/all/': [
    {
      type: 'authentik_stages_authenticator_webauthn.WebAuthnDevice',
      pk: '11',
      name: '我的通行密钥',
      confirmed: true
    },
    {
      type: 'authentik_stages_authenticator_totp.TOTPDevice',
      pk: '12',
      name: '手机验证器',
      confirmed: true
    }
  ],
  '/api/v3/sources/user_connections/all/': {
    results: [
      {
        pk: 8,
        user: 42,
        source_obj: { name: 'Discord', slug: 'discord' },
        created: '2026-11-08T09:05:00Z'
      }
    ]
  },
  '/api/v3/sources/all/user_settings/': [
    { title: 'Google', object_uid: 'google', configure_url: '/source/oauth/login/google/' },
    { title: 'Telegram', object_uid: 'telegram', component: 'ak-user-settings-source-telegram' }
  ]
}
const page =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hyperion 11 · 本机预览</title><style>body{font:16px/1.8 system-ui;background:#e3f4ff;color:#15344e;margin:10vh auto;padding:0 24px;max-width:36rem}a{display:block;margin:12px 0;background:white;color:#15648f;border-radius:14px;padding:12px 20px;text-decoration:none}img{width:150px}a:hover{outline:2px solid}</style><img src="/h11/brand/logo-light.png" alt="Hyperion 11"><h1>本机预览</h1><p>使用虚构资料查看页面。只读模式不会连接线上服务或保存输入。请勿输入真实密码、手机号或验证码。</p><a href="/__preview/login">登录页</a><a href="/__preview/register">公开注册</a><a href="/__preview/internal">内部注册</a><a href="/__preview/recover">找回密码</a><a href="/__preview/account">用示例账号查看个人中心</a></html>'

const routes = {
  login: '/login',
  register: '/register',
  internal: '/register/internal',
  recover: '/recover',
  account: '/account/profile'
}
export async function demoOrigin(req) {
  const path = new URL(req.url).pathname
  const signed = req.headers.get('cookie')?.split(/;\s*/).includes('demo=signed')
  const json = (data, status = 200) =>
    Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
  if (
    path === '/__preview/' ||
    path === '/__preview' ||
    path.startsWith('/source/') ||
    path === '/if/user/'
  ) {
    return new Response(page, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    })
  }
  const demo = path.match(/^\/__preview\/(\w+)$/)?.[1]
  if (req.method === 'GET' && Object.hasOwn(routes, demo)) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: routes[demo],
        'Cache-Control': 'no-store',
        'Set-Cookie':
          'demo=' + (demo === 'account' ? 'signed' : 'guest') + '; Path=/; HttpOnly; SameSite=Strict'
      }
    })
  }
  if (path === '/api/v3/core/users/me/')
    return signed ? json({ user }) : json({ detail: 'Anonymous' }, 403)
  if (path === '/flows/-/cancel/')
    return new Response(null, { status: 302, headers: { location: '/login' } })
  if (path.startsWith('/api/v3/flows/executor/')) {
    const slug = path.split('/').at(-2)
    if (slug === flows.logout)
      return new Response(
        JSON.stringify({ component: 'xak-flow-redirect', to: '/', final_redirect: true }),
        {
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': 'demo=guest; Path=/; HttpOnly; SameSite=Strict'
          }
        }
      )
    return json(req.method === 'GET' && Object.hasOwn(steps, slug) ? steps[slug] : previewOnly)
  }
  if (signed && req.method === 'GET' && Object.hasOwn(collections, path)) return json(collections[path])
  return json({ detail: '本机预览未连接身份服务。' }, 403)
}
