export function isAnonymous(user) {
  return !user?.pk || user.username === 'AnonymousUser' || user.is_active === false
}

export function toSessionUser(user) {
  return {
    pk: user.pk,
    uid: user.uid,
    username: user.username,
    name: user.name || user.username,
    email: user.email || '',
    avatar: user.avatar || '',
    isSuperuser: Boolean(user.is_superuser),
    groups: (user.groups_obj ?? user.groups ?? [])
      .map((group) => (typeof group === 'string' ? group : group?.name))
      .filter(Boolean)
  }
}

// Application destinations must come from an Authentik response, never from a query parameter.
export function safeLink(raw, origin = window.location.origin, external = false) {
  if (
    typeof raw !== 'string' ||
    !raw.trim() ||
    raw.includes('\\') ||
    Array.from(raw).some((c) => c.charCodeAt(0) < 32)
  )
    return ''
  try {
    const url = new URL(raw, origin)
    if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return ''
    if (url.origin !== origin && (!external || url.protocol !== 'https:')) return ''
    return url.href
  } catch {
    return ''
  }
}

export function safeImage(raw, origin = window.location.origin) {
  // Authentik also serves generated initials as data URI images. Only use in <img>.
  if (/^data:image\/(?:png|jpeg|webp|gif|svg\+xml)[;,]/i.test(raw)) return raw
  return safeLink(raw, origin, true)
}

export function providerFor(path, allowed, origin = window.location.origin) {
  const href = safeLink(path, origin)
  if (!href) return null
  const match = new URL(href).pathname.match(
    /^\/source\/(?:oauth\/login\/([\w-]+)\/?|telegram\/([\w-]+)\/start\/?)$/
  )
  const slug = match?.[1] || match?.[2]
  return slug && allowed.includes(slug) ? { slug, href } : null
}

export function loginProviders(challenge, allowed, origin = window.location.origin) {
  return (challenge?.sources || []).flatMap((source) => {
    const target = providerFor(source.challenge?.to || source.challenge, allowed, origin)
    return target ? [{ ...target, name: source.name, icon: safeImage(source.icon_url, origin) }] : []
  })
}

export function flowQuery(search) {
  // Preserve opaque OAuth state byte-for-byte. UI-only parameters never reach the executor.
  return search
    .replace(/^\?/, '')
    .split('&')
    .filter(
      (part) => !['h11_native', 'returnTo'].includes(new URLSearchParams(part).keys().next().value)
    )
    .join('&')
}

export function errorsFor(challenge, key) {
  const messages = challenge?.response_errors?.[key] ?? []
  if (!Array.isArray(messages)) return ''
  return messages
    .map((e) => (typeof e === 'string' ? e : e?.string || e?.message))
    .filter(Boolean)
    .join(' ')
}

export function deliveryError(result) {
  const failure = '无法发送验证码，请重试。'
  if (result?.component !== 'ak-stage-authenticator-validate') return failure
  for (const [key, messages] of Object.entries(result.response_errors ?? {})) {
    if (!Array.isArray(messages)) return failure
    for (const item of messages) {
      const message = typeof item === 'string' ? item : item?.string
      // Only this exact validation result is expected from a selection without a code.
      if (key === 'non_field_errors' && message === 'Empty response') continue
      return message || failure
    }
  }
  const problem = result.flow_info?.messages?.find((m) => m.level === 'error')
  return problem ? problem.message || failure : ''
}

export function humanError(e) {
  const status = e?.statusCode ?? e?.status
  if (status === 429) return '操作太频繁，请稍后再试。'
  if (status === 401 || status === 403) return '会话已过期，或当前账号没有权限。请刷新页面后重试。'
  if (status === 404) return '此服务暂未启用，请使用其他方式。'
  if (status === 413) return '上传的文件太大，请缩小图片后重试。'
  if (status >= 500) return '身份服务暂时不可用，请稍后再试。'
  // Fetch exceptions can contain query strings, including one-time tokens.
  return '连接未完成，请检查网络后重试。'
}

export function isOwnRecord(item, user) {
  const pk = item.user?.pk ?? item.user
  return Boolean(user?.pk && pk != null && String(pk) === String(user.pk))
}

export function normalizeSession(session) {
  const ua = session.user_agent ?? {}
  const geo = session.geo_ip ?? {}
  return {
    id: session.uuid,
    current: Boolean(session.current),
    ip: session.last_ip || '',
    client:
      [ua.user_agent?.family, ua.os?.family].filter(Boolean).join(' · ') ||
      session.last_user_agent ||
      '未知设备',
    location: [geo.city, geo.country].filter(Boolean).join(' · '),
    lastUsed: session.last_used,
    expires: session.expires
  }
}

export function deviceType(device) {
  const type = String(device.type || device.meta_model_name || '').toLowerCase()
  return ['webauthn', 'totp', 'static', 'duo', 'email', 'sms'].find((kind) => type.includes(kind))
}

export const deviceNames = {
  webauthn: '通行密钥或安全密钥',
  totp: '身份验证器应用',
  static: '恢复码',
  sms: '短信验证码',
  email: '邮箱验证码',
  duo: 'Duo 推送'
}
