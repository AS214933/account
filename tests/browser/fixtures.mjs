import { test as base, expect } from '@playwright/test'
export { expect }
export const test = base.extend({
  ak: async ({ page, context, baseURL }, use) => {
    const state = {
      me: null,
      reads: [],
      posts: [],
      cancels: 0,
      scripts: [],
      external: [],
      failures: [],
      async signIn() {
        this.me = {
          pk: 23,
          username: 'haru',
          name: '春日',
          email: 'haru@example.org',
          is_active: true,
          is_superuser: true,
          groups: [{ name: 'Aurora' }]
        }
      },
      async switchEdge(name) {
        await context.addCookies([{ url: baseURL, name: 'test_edge', value: name }])
      },
      enqueue(...items) {
        this.scripts.push(...items)
      }
    }
    await context.addCookies([
      { url: baseURL, name: 'authentik_csrf', value: 'csrf-fixture' },
      { url: baseURL, name: 'authentik_session', value: 'session-fixture', httpOnly: true }
    ])
    page.on('pageerror', (e) => state.failures.push(e.message))
    await page.route('**/*', async (r) => {
      const req = r.request()
      const url = new URL(req.url())
      if (url.origin !== baseURL && url.origin !== 'http://localhost:4181') {
        state.external.push(req.url())
        return r.fulfill({ contentType: 'text/html', body: '<p>Fixture application</p>' })
      }
      if (url.pathname === '/api/v3/core/users/me/') {
        return r.fulfill(
          state.me
            ? { json: { user: state.me } }
            : { status: 403, json: { detail: 'Authentication required' } }
        )
      }
      if (url.pathname === '/api/v3/stages/all/user_settings/') return r.fulfill({ json: [] })
      if (url.pathname === '/flows/-/cancel/') {
        state.cancels++
        return r.fulfill({ status: 302, headers: { location: '/login' } })
      }
      if (url.pathname.startsWith('/api/v3/flows/executor/')) {
        const record = {
          slug: url.pathname.split('/').at(-2),
          query: url.searchParams.get('query'),
          method: req.method(),
          headers: await req.allHeaders(),
          body: req.postDataJSON()
        }
        if (record.method === 'POST') state.posts.push(record)
        else state.reads.push(record)
        const script = state.scripts.shift()
        if (!script) {
          state.failures.push('unexpected ' + req.method() + ' for ' + record.slug)
          return r.fulfill({ status: 500, json: { detail: 'Unexpected call' } })
        }
        const next = typeof script === 'function' ? await script(record, state) : script
        if (next.status) return r.fulfill(next)
        return r.fulfill({ json: next })
      }
      if (url.pathname.startsWith('/api/v3/')) {
        state.failures.push('unexpected ' + req.method() + ' on ' + url.pathname)
        return r.fulfill({ status: 404, json: {} })
      }
      return r.continue()
    })
    await use(state)
    expect(state.failures).toEqual([])
    expect(state.scripts).toHaveLength(0)
    for (const record of state.posts) {
      expect(record.headers['x-authentik-csrf']).toBe('csrf-fixture')
      expect(record.headers.cookie).toContain('authentik_session=session-fixture')
    }
  }
})

export const identify = {
  component: 'ak-stage-identification',
  user_fields: ['email', 'username'],
  password_fields: false,
  passwordless_url: '/if/flow/h11-passkey-login/',
  sources: ['google', 'discord', 'github', 'h11-origami'].map((name) => ({
    name,
    challenge: { component: 'xak-flow-redirect', to: '/source/oauth/login/' + name + '/' }
  }))
}
export const password = { component: 'ak-stage-password', pending_user: 'haru' }
export const redirect = (to = '/', final = true) => ({
  component: 'xak-flow-redirect',
  to,
  final_redirect: final
})
export const signed = async (_, ak) => {
  await ak.signIn()
  return redirect()
}
export const prompt = (...fields) => ({ component: 'ak-stage-prompt', fields })
export const field = (key, type, label, extra = {}) => ({
  field_key: key,
  type,
  label,
  required: true,
  order: 1,
  initial_value: '',
  placeholder: '',
  ...extra
})
export const passwordPrompt = prompt(
  field('password', 'password', '新密码'),
  field('password_repeat', 'password', '确认密码', { order: 2 })
)
export const validation = (...names) => ({
  component: 'ak-stage-authenticator-validate',
  configuration_stages: [],
  device_challenges: names.map((name, i) => ({
    device_class: name,
    device_uid: String(i + 1),
    last_used: null,
    challenge: {}
  }))
})
export const click = (page, name = '继续') => page.getByRole('button', { name, exact: true }).click()
export const type = (page, name, value) => page.getByLabel(name, { exact: true }).fill(value)
export const heading = (page, name) =>
  expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
