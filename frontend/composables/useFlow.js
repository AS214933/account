// Fresh starts clear the old plan. Provider and email continuations must retain it.
// Authentik owns every transition. No token, credential or flow state is persisted here.
export function useFlow(kind, { resume = false, query = '' } = {}) {
  const auth = useAuthStore()
  const ak = useAuthentik()
  const slug = useRuntimeConfig().public.flows[kind]
  const endpoint = '/flows/executor/' + slug + '/?query=' + encodeURIComponent(query)
  const challenge = shallowRef(null)
  const error = ref('')
  const busy = ref(false)
  const complete = ref(false)
  const interrupted = ref(false)
  let serial = 0
  let controller
  let channel
  onScopeDispose(() => {
    serial++
    controller?.abort()
    channel?.close()
  })

  // Authentik stores one active flow plan per session. A second tab starting a flow
  // must not cause an old form to POST credentials into that new plan.
  function claimTab() {
    if (channel || !window.BroadcastChannel) return
    try {
      channel = new BroadcastChannel('h11.flow')
      channel.onmessage = (event) => {
        if (event.data !== 'started' || complete.value) return
        serial++
        controller?.abort()
        challenge.value = null
        error.value = ''
        interrupted.value = true
        busy.value = false
      }
      channel.postMessage('started')
    } catch {
      /* Storage-restricted browsers may not allow cross-tab communication. */
    }
  }

  async function cancel(signal) {
    const r = await fetch('/flows/-/cancel/', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      signal
    })
    if (r.type !== 'opaqueredirect' && !r.ok) throw new Error('Could not reset')
  }

  async function run(operation) {
    if (busy.value || complete.value || interrupted.value || !slug) return
    const id = ++serial
    busy.value = true
    error.value = ''
    controller = new AbortController()
    const signal = controller.signal
    const timeout = setTimeout(() => controller.abort(), 45000)
    try {
      const next = await operation(signal)
      if (serial !== id) return
      if (!next?.component) throw new Error('Invalid challenge')
      if (next.component === 'ak-stage-session-end') await cancel(signal)
      if (serial !== id) return
      if (next.component === 'xak-flow-redirect') {
        // Origami and some external source stages are mid-flow redirects.
        // A resumed OAuth flow is about to leave this origin. Avoid an extra
        // session request before handing the authorization code to the app.
        let sameOrigin = true
        try {
          sameOrigin = new URL(next.to, window.location.origin).origin === window.location.origin
        } catch {
          /* destination validation will show the safe error later */
        }
        if (next.final_redirect !== false && (!resume || sameOrigin)) await auth.fetchSession()
        if (serial !== id) return
        // A stage policy can skip setup if the address changed in another tab.
        // A final redirect alone does not prove that a device was saved.
        if (kind === 'emailMfa' && next.final_redirect !== false && sameOrigin && auth.user) {
          const devices = await listAll(
            (path, options) => ak(path, { ...options, signal }),
            '/authenticators/all/'
          ).catch(() => [])
          if (serial !== id) return
          if (!devices.some((d) => deviceType(d) === 'email' && d.confirmed === true)) {
            complete.value = true
            challenge.value = null
            error.value = '未能确认邮箱验证器已绑定。请返回双重验证页面检查后重试。'
            return
          }
        }
        complete.value = true
      }
      challenge.value = next
      return next
    } catch (e) {
      if (serial === id) error.value = humanError(e)
    } finally {
      clearTimeout(timeout)
      if (serial === id) busy.value = false
    }
  }
  function begin() {
    return run(async (signal) => {
      claimTab()
      if (!resume) await cancel(signal)
      return ak(endpoint, { signal })
    })
  }
  function submit(payload = {}) {
    if (!challenge.value) return
    return run((signal) =>
      ak(endpoint, {
        method: 'POST',
        body: { ...payload, component: challenge.value.component },
        signal
      })
    )
  }

  // SMS/email selection sends a code. Authentik deliberately stays on the same challenge
  // and can return an "Empty response" validation message when no code was submitted.
  async function notifyDevice(device) {
    if (
      busy.value ||
      complete.value ||
      interrupted.value ||
      !['sms', 'email'].includes(device.device_class)
    )
      return false
    const id = ++serial
    busy.value = true
    error.value = ''
    controller = new AbortController()
    const attempt = controller
    const timeout = setTimeout(() => attempt.abort(), 45000)
    try {
      const result = await ak(endpoint, {
        method: 'POST',
        body: {
          component: 'ak-stage-authenticator-validate',
          selected_challenge: device
        },
        signal: attempt.signal
      })
      if (id !== serial) return false
      error.value = deliveryError(result)
      return !error.value
    } catch (e) {
      if (id === serial) error.value = humanError(e)
      return false
    } finally {
      clearTimeout(timeout)
      if (id === serial) busy.value = false
    }
  }
  return { challenge, error, busy, complete, interrupted, begin, submit, notifyDevice, slug }
}
