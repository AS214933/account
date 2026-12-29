// Provider code must be explicitly allowlisted together with CSP. The server selects
// and verifies each challenge. There is no client-side fail-open or region downgrade.
const adapters = [
  { name: 'turnstile', origin: 'https://challenges.cloudflare.com', path: '/turnstile/v0/api.js' }
]
export function captchaProvider(value) {
  try {
    const url = new URL(value)
    return (
      adapters.find(
        (a) => url.origin === a.origin && url.pathname === a.path && !url.username && !url.password
      ) || null
    )
  } catch {
    return null
  }
}
const loads = new Map()
export function loadCaptcha(provider) {
  if (loads.has(provider.name)) return loads.get(provider.name)
  const task = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      loads.delete(provider.name)
      script.remove()
      reject(new Error('安全验证加载失败，请重试。'))
    }
    const timer = setTimeout(fail, 15000)
    script.src = provider.origin + provider.path + '?render=explicit'
    script.async = true
    script.onerror = fail
    script.onload = () => {
      clearTimeout(timer)
      if (!window[provider.name]?.render) {
        fail()
        return
      }
      resolve(window[provider.name])
    }
    document.head.append(script)
  })
  loads.set(provider.name, task)
  return task
}
