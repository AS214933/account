export function useAuthentik() {
  const config = useRuntimeConfig()
  return $fetch.create({
    baseURL: config.public.authentikApiUrl,
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'follow',
    retry: 0,
    timeout: 30000,
    headers: { Accept: 'application/json' },
    onRequest({ options }) {
      if (['GET', 'HEAD'].includes((options.method ?? 'GET').toUpperCase())) return
      const csrf = document.cookie.match(/(?:^|;\s*)authentik_csrf=([^;]+)/)?.[1]
      if (!csrf) return
      const headers = new Headers(options.headers)
      headers.set('X-authentik-CSRF', decodeURIComponent(csrf))
      options.headers = headers
    }
  })
}
