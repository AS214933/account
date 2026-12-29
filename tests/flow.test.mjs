import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDocument } from 'yaml'
import { readFile } from 'node:fs/promises'
import { flows } from '../shared/portal.ts'
import { destination, handoff, nativeUrl, uidLabel } from '../frontend/utils/flowUi.js'
import { captchaProvider } from '../frontend/utils/captcha.js'
import {
  loginProviders,
  safeLink,
  safeImage,
  isOwnRecord,
  isAnonymous,
  toSessionUser,
  flowQuery,
  humanError
} from '../frontend/utils/authentik.js'
import { promptBody, promptValues, promptErrors, imageProblem } from '../frontend/utils/prompts.js'
import { listAll } from '../frontend/composables/useCollection.js'

const origin = 'https://sso.haori.ink'
const user = { pk: 7, username: 'demo' }
const dest = (kind, to, extra = {}) =>
  destination({ kind, origin, redirect: { to, final_redirect: true }, user, ...extra })

test('anonymous, disabled and unresolved users never yield a valid sign-in', () => {
  for (const value of [null, {}, { pk: 1, username: 'AnonymousUser' }, { ...user, is_active: false }])
    assert.equal(isAnonymous(value), true)
  assert.equal(isAnonymous(user), false)
  assert.ok(dest('login', '/', { user: null }).error)
  assert.ok(dest('logout', '/').error)
  assert.equal(dest('logout', '/', { user: null }).path, '/signed-out')
  const session = toSessionUser({
    ...user,
    groups: [{ name: 'Users' }, 'Editors'],
    settings: { key: 'private' },
    attributes: { test: true }
  })
  assert.deepEqual(session.groups, ['Users', 'Editors'])
  assert.ok(!session.settings && !session.attributes)
  assert.equal(uidLabel({ user_fields: ['email', 'username'] }), '用户名或邮箱')
  assert.equal(uidLabel({ user_fields: ['email'] }), '邮箱')
})
test('redirects distinguish intermediate source hops, application returns and ordinary sign-in', () => {
  assert.equal(
    dest('internal', '/source/oauth/login/h11-origami/', { user: null }).href,
    origin + '/source/oauth/login/h11-origami/'
  )
  assert.equal(
    dest('internal', 'https://id.example.org/step', {
      user: null,
      redirect: { to: 'https://id.example.org/step', final_redirect: false }
    }).href,
    'https://id.example.org/step'
  )
  assert.equal(
    dest('consent', 'https://app.example.org/cb?state=x%2By', { resume: true }).href,
    'https://app.example.org/cb?state=x%2By'
  )
  assert.equal(dest('login', '/', { returnTo: '/account/groups' }).path, '/account/groups')
  for (const value of [
    'https://other.example/',
    '//elsewhere',
    '/account/%2e%2e',
    '/login',
    '/account/missing',
    ['/account/mfa']
  ]) {
    assert.equal(dest('login', '/', { returnTo: value }).path, '/account/profile')
  }
  assert.ok(dest('consent', 'javascript:alert(1)', { resume: true }).error)
  assert.equal(dest('sms', '/', { user: null }).path, '/login')
  assert.equal(dest('totp', '/').path, '/account/mfa')
  assert.equal(dest('settings', '/').path, '/account/profile')
})
test('oauth parameters and one-time-link parameters survive without being decoded twice', () => {
  const q = 'client_id=client&next=%2Fapplication%2Fo%2F&state=x%2By+%3D&flow_token=opaque'
  assert.equal(flowQuery('?' + q + '&returnTo=x&h11_native=1'), q)
  assert.equal(nativeUrl('register', q), '/if/flow/h11-public-enrollment/?' + q + '&h11_native=1')
  assert.ok(!humanError(new Error(q)).includes('flow_token'))
})
test('switching flows carries only a unique same-origin return and approved account pages', () => {
  const next = 'next=%2Fapplication%2Fo%2Fauthorize%2F%3Fx%3Da%252Bb&state=q%2Br'
  assert.equal(handoff('?' + next + '&flow_token=one-use&invitation=secret', origin), '?' + next)
  assert.equal(
    handoff('?flow_token=secret&returnTo=%2Faccount%2Fmfa', origin),
    '?returnTo=%2Faccount%2Fmfa'
  )
  assert.equal(flowQuery('?%68%31%31_native=1&%72eturnTo=x&state=ok'), 'state=ok')
  for (const value of ['//elsewhere/', 'https://elsewhere/', '/\\elsewhere/', 'foo', '']) {
    assert.equal(handoff('?state=x&next=' + encodeURIComponent(value), origin), '')
  }
  assert.equal(handoff('?next=/a&n%65xt=/b&returnTo=/admin', origin), '')
})
test('untrusted URLs, unknown sources and unapproved CAPTCHA scripts stay disabled', () => {
  for (const url of [
    'data:text/html,test',
    'javascript:alert(1)',
    'https://a:b@host/',
    'file:///local',
    'https://a\\b/',
    '//other.example/',
    '/t\nh'
  ])
    assert.equal(safeLink(url, origin), '')
  assert.equal(safeImage('data:text/html,bad', origin), '')
  assert.equal(safeImage('data:image/png;base64,AQ==', origin), 'data:image/png;base64,AQ==')
  assert.equal(safeLink('http://other.example/', origin, true), '')
  assert.equal(safeLink('https://other.example/', origin, true), 'https://other.example/')
  const sources = [
    '/source/oauth/login/google/',
    '/source/oauth/login/h11-origami/',
    '/source/telegram/telegram/start/',
    'https://other.example/source/oauth/login/google/'
  ]
  assert.deepEqual(
    loginProviders(
      { sources: sources.map((to) => ({ name: 'test', challenge: { to } })) },
      ['google', 'telegram'],
      origin
    ).map((p) => p.slug),
    ['google', 'telegram']
  )
  assert.equal(
    captchaProvider('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').name,
    'turnstile'
  )
  for (const url of [
    'http://challenges.cloudflare.com/turnstile/v0/api.js',
    'https://bad.example/turnstile/v0/api.js',
    '/api.js',
    'https://challenges.cloudflare.com/a.js'
  ])
    assert.equal(captchaProvider(url), null)
})
test('required region consent needs a deliberate click and static HTML is excluded from submissions', () => {
  const fields = [
    { field_key: 'h11_public_cn_static', type: 'static', initial_value: '<b>notice</b>' },
    { field_key: 'h11_public_cn_checkbox', type: 'checkbox', required: true, initial_value: 'true' },
    {
      field_key: 'h11_old_account',
      type: 'radio-button-group',
      choices: [{ value: 'yes' }, { value: 'no' }],
      required: true
    },
    { field_key: 'h11_claimed', type: 'text_read_only', initial_value: 'original' },
    { field_key: '__proto__', type: 'text' },
    { field_key: 'component', type: 'hidden' }
  ]
  const model = promptValues(fields)
  assert.equal(model.h11_public_cn_checkbox, false)
  assert.equal(Object.keys(promptErrors(fields, model)).length, 2)
  Object.assign(model, {
    h11_public_cn_checkbox: true,
    h11_old_account: 'no',
    h11_claimed: 'changed',
    extra: true
  })
  assert.deepEqual(promptErrors(fields, model), {})
  assert.deepEqual(
    { ...promptBody(fields, model) },
    { h11_public_cn_checkbox: true, h11_old_account: 'no', h11_claimed: 'original' }
  )
})
test('empty uploads are omitted and conflicting photo choices cannot be submitted', () => {
  const fields = [
    { field_key: 'h11_picture', type: 'file' },
    { field_key: 'h11_remove', type: 'checkbox' }
  ]
  assert.deepEqual({ ...promptBody(fields, promptValues(fields)) }, { h11_remove: false })
  assert.ok(promptErrors(fields, { h11_picture: 'data:', h11_remove: true }).h11_remove)
  assert.ok(promptErrors([], { password: 'A', password_repeat: 'B' }).password_repeat)
  assert.equal(imageProblem({ type: 'image/png', size: 10485760 }), '')
  assert.ok(imageProblem({ type: 'image/png', size: 10485761 }))
  assert.ok(imageProblem({ type: 'image/svg+xml', size: 2048 }))
})
test('pagination is numeric and a missing owner is never accepted', async () => {
  const data = await listAll(
    async (_, opts) => ({
      results: [opts.params.page],
      pagination: { next: opts.params.page === 1 ? 2 : 0 }
    }),
    '/'
  )
  assert.deepEqual(data, [1, 2])
  await assert.rejects(
    listAll(async () => ({ results: [1], pagination: { next: 'https://other.example' } }), '/')
  )
  assert.equal(isOwnRecord({ user: 7 }, user), true)
  assert.equal(isOwnRecord({ user: 8 }, user), false)
  assert.equal(isOwnRecord({}, user), false)
})
test('email recovery blueprint references an existing password prompt, cannot create accounts, activate or log users in', async () => {
  const doc = parseDocument(await readFile('authentik/h11-email-recovery.yaml', 'utf8'))
  assert.deepEqual(doc.errors, [])
  for (const warning of doc.warnings) assert.match(warning.message, /Unresolved tag: !(KeyOf|Find)/)
  const { entries } = doc.toJS()
  const byId = Object.fromEntries(entries.filter((e) => e.id).map((e) => [e.id, e]))
  assert.equal(byId.recovery.identifiers.slug, flows.email)
  assert.equal(byId.recovery.attrs.authentication, 'require_unauthenticated')
  assert.ok(byId.identify.attrs.pretend_user_exists && !byId.identify.attrs.show_matched_user)
  assert.equal(byId.verify.attrs.template, 'email/password_reset.html')
  assert.equal(byId.verify.attrs.activate_user_on_success, false)
  assert.equal(byId.save.attrs.user_creation_mode, 'never_create')
  assert.ok(!entries.some((e) => e.model.includes('user_login') || e.model.includes('brand')))
  const bindings = entries
    .filter((e) => e.model === 'authentik_flows.flowstagebinding')
    .map((e) => e.identifiers)
  assert.deepEqual(
    bindings.map((b) => b.order),
    [10, 20, 30, 40]
  )
  assert.deepEqual(
    bindings.map((b) => b.stage),
    [
      'identify',
      'verify',
      ['authentik_stages_prompt.promptstage', ['name', 'default-password-change-prompt']],
      'save'
    ]
  )
  assert.ok(bindings.every((b) => b.target === 'recovery'))
})
