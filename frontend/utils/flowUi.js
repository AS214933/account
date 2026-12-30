import { pages, flows } from '../../shared/portal.ts'
import { safeLink } from './authentik.js'

export const pageTitles = {
  login: '登录',
  register: '创建账号',
  internal: '内部注册',
  sms: '短信找回密码',
  email: '邮箱找回密码',
  passkey: '使用通行密钥登录',
  settings: '编辑个人资料',
  changeEmail: '更换邮箱',
  phone: '绑定或更换手机号',
  unlink: '解除手机号绑定',
  password: '修改密码',
  emailMfa: '设置邮箱验证码',
  totp: '设置验证器',
  webauthn: '添加通行密钥',
  codes: '生成恢复码',
  logout: '退出登录',
  authorize: '返回应用',
  consent: '授权应用',
  end: '应用已退出',
  source: '登录',
  enrollSource: '完善账号信息'
}

export const mfaSetupKinds = ['totp', 'webauthn', 'codes', 'emailMfa']
export const setupKinds = ['settings', 'changeEmail', 'phone', 'unlink', 'password', ...mfaSetupKinds]
export const recoveryKinds = ['email', 'sms']
export const validateStage = 'ak-stage-authenticator-validate'

export function accountReturn(value) {
  return typeof value === 'string' && value.startsWith('/account/') && pages.includes(value) ? value : ''
}

// A transition to a different flow is a new request. Carry the application continuation
// without copying activation tokens, invitations, login hints, or arbitrary parameters.
export function handoff(search, origin = window.location.origin) {
  const params = new URLSearchParams(search)
  const allowed = new Set()
  const unique = (name) => params.getAll(name).length === 1
  const next = params.get('next')
  if (unique('next') && next.startsWith('/') && !next.startsWith('//') && safeLink(next, origin)) {
    allowed.add('next')
    for (const key of ['client_id', 'state', 'scope']) if (unique(key)) allowed.add(key)
  }
  if (unique('returnTo') && accountReturn(params.get('returnTo'))) allowed.add('returnTo')
  const parts = search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => allowed.has(new URLSearchParams(part).keys().next().value))
  return parts.length ? '?' + parts.join('&') : ''
}

export function stageTitle(kind, c) {
  const comp = c?.component
  if (comp === 'ak-stage-password') return '输入密码'
  if (comp === 'ak-stage-access-denied') return '无法继续'
  if (comp === 'ak-stage-flow-error') return '流程遇到问题'
  if (comp === 'ak-stage-email') return '请查收邮件'
  if (comp === 'ak-stage-authenticator-email') return '设置邮箱验证码'
  if (comp === 'ak-stage-consent') return '授权应用'
  if (comp === 'ak-stage-session-end') return '已退出应用'
  if (comp === 'ak-stage-user-login') return '保持登录状态？'
  if (comp === validateStage && kind !== 'passkey') return '验证你的身份'
  if (comp === 'ak-stage-prompt') {
    const keys = c.fields?.map((f) => f.field_key) || []
    if (keys.some((k) => k.endsWith('_static'))) return '隐私与数据处理'
    if (keys.includes('token')) return '输入邀请码'
    if (keys.includes('h11_code')) return '验证新邮箱'
    if (keys.includes('h11_phone_code')) return '验证手机号'
    if (keys.includes('password'))
      return recoveryKinds.includes(kind) ? '重设密码' : kind === 'password' ? '修改密码' : '设置密码'
    if (keys.includes('h11_old_account')) return '关联原有账号'
  }
  return pageTitles[kind]
}

// Only a redirect issued by the executor can leave this origin. A local "returnTo"
// can only point to a known signed-in portal page, even if a caller encodes a URL.
export function destination({ kind, redirect, resume, user, returnTo, origin }) {
  const link = safeLink(redirect.to, origin, true)
  if (!link) return { error: '返回地址无效，请重新打开原应用。' }
  const url = new URL(link)
  const same = url.origin === origin
  const continuation =
    redirect.final_redirect === false ||
    (same && /^\/(source|application|if\/flow|flows|outpost\.goauthentik\.io)\//.test(url.pathname))
  if (continuation) return { href: link }
  if (kind === 'logout') {
    if (user) return { error: '未能确认退出，请刷新后重试。' }
    if (resume && (!same || !['/', '/if/user/', '/login'].includes(url.pathname))) return { href: link }
    return { path: '/signed-out' }
  }
  if (resume && (!same || !['/', '/if/user/'].includes(url.pathname))) return { href: link }
  if (recoveryKinds.includes(kind))
    return { message: '密码已重设', path: user ? '/account/profile' : '/login' }
  if (setupKinds.includes(kind)) {
    if (!user) return { error: '会话已过期，请重新登录后检查修改结果。' }
    const mfa = mfaSetupKinds.includes(kind)
    return { message: '更改已保存', path: mfa ? '/account/mfa' : '/account/profile' }
  }
  if (!user) return { error: '没有检测到有效登录会话，请重新登录。' }
  return { path: accountReturn(returnTo) || '/account/profile' }
}

export function nativeUrl(kind, query) {
  return '/if/flow/' + flows[kind] + '/?' + (query ? query + '&' : '') + 'h11_native=1'
}

export function uidLabel(c) {
  const fields = c.user_fields || []
  if (fields.includes('email') && fields.includes('username')) return '用户名或邮箱'
  return fields.includes('email') ? '邮箱' : '用户名'
}
