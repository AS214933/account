// Single allowlist consumed by Nuxt, both edge targets and the release checks.
export const host = 'sso.haori.ink'
export const sourceReturn = '/if/user/settings/sources'
export const flows = {
  login: 'default-authentication-flow',
  passkey: 'h11-passkey-login',
  register: 'h11-public-enrollment',
  internal: 'h11-internal-enrollment',
  sms: 'h11-sms-recovery',
  email: 'h11-email-recovery',
  settings: 'h11-user-settings',
  changeEmail: 'h11-email-change',
  phone: 'h11-phone-setup',
  unlink: 'h11-phone-unlink',
  password: 'default-password-change',
  // Enter through Authentik's signed-in /flows/-/configure/<uuid>/ redirect.
  // No direct /account link that could start a second plan or send an extra code.
  emailMfa: 'h11-email-mfa-setup',
  totp: 'default-authenticator-totp-setup',
  webauthn: 'default-authenticator-webauthn-setup',
  codes: 'default-authenticator-static-setup',
  logout: 'default-invalidation-flow',
  consent: 'default-provider-authorization-explicit-consent',
  authorize: 'default-provider-authorization-implicit-consent',
  end: 'default-provider-invalidation-flow',
  source: 'default-source-authentication',
  enrollSource: 'default-source-enrollment'
} as const

export type FlowKind = keyof typeof flows

export const entries = {
  '/login': 'login',
  '/login/passkey': 'passkey',
  '/register': 'register',
  '/register/internal': 'internal',
  '/recover/sms': 'sms',
  '/recover/email': 'email',
  '/logout': 'logout',
  '/account/profile/edit': 'settings',
  '/account/avatar': 'settings',
  '/account/email': 'changeEmail',
  '/account/phone': 'phone',
  '/account/phone/unlink': 'unlink',
  '/account/password': 'password',
  '/account/mfa/totp': 'totp',
  '/account/mfa/passkey': 'webauthn',
  '/account/mfa/codes': 'codes'
} as const satisfies Record<string, FlowKind>

export const pages = [
  '/',
  '/recover',
  '/signed-out',
  '/account',
  '/account/profile',
  '/account/groups',
  '/account/applications',
  '/account/connected',
  '/account/sessions',
  '/account/mfa',
  ...Object.keys(entries)
]

export const nativeFlows = Object.fromEntries(
  Object.entries(flows).map(([kind, slug]) => ['/if/flow/' + slug, kind])
) as Record<string, FlowKind>

export function canonical(path: string) {
  return path === '/' ? '/' : path.replace(/\/$/, '')
}

export function portalPath(path: string) {
  const p = canonical(path)
  return pages.includes(p) || Object.hasOwn(nativeFlows, p)
}

export function flowAt(path: string): FlowKind | undefined {
  const p = canonical(path)
  if (Object.hasOwn(nativeFlows, p)) return nativeFlows[p]
  return entries[p as keyof typeof entries]
}
