import { flows } from './shared/portal'

export default defineNuxtConfig({
  srcDir: 'frontend/',
  dir: { public: 'public' },
  ssr: false,
  spaLoadingTemplate: 'spa-loading-template.html',
  devtools: { enabled: false },
  telemetry: false,
  hooks: {
    'build:manifest'(manifest) {
      // One shell serves every route. Speculative script prefetch would fetch account
      // chunks on login and duplicate imports already in the service worker cache.
      // Leave entry modulepreload hints and normal dynamic imports intact.
      for (const chunk of Object.values(manifest)) {
        if (chunk.resourceType === 'script') chunk.prefetch = false
      }
    }
  },
  vite: { build: { license: { fileName: 'h11/_nuxt/THIRD-PARTY.txt' } } },
  compatibilityDate: '2026-07-01',
  modules: ['@pinia/nuxt'],
  css: [
    '~/assets/css/main.css',
    '@fontsource/ubuntu/latin-300.css',
    '@fontsource/ubuntu/latin-400.css',
    '@fontsource/ubuntu/latin-500.css',
    '@fontsource/ubuntu/latin-700.css',
    '@fontsource/ubuntu-mono/latin-400.css'
  ],
  app: {
    buildAssetsDir: '/h11/_nuxt/',
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: 'Hyperion 11',
      meta: [
        { name: 'referrer', content: 'no-referrer' },
        { name: 'robots', content: 'noindex, nofollow' },
        { name: 'color-scheme', content: 'light dark' }
      ],
      link: [{ rel: 'icon', type: 'image/png', href: '/h11/brand/favicon-light.png', key: 'favicon' }]
    }
  },
  runtimeConfig: {
    public: {
      flows,
      authentikApiUrl: '/api/v3',
      emailRecovery: process.env.H11_EMAIL_RECOVERY === 'true',
      // Public source slugs. Internal claim sources must never be exposed here.
      loginSources: ['discord', 'google', 'telegram']
    }
  },
  experimental: { appManifest: false, payloadExtraction: false, emitRouteChunkError: 'manual' },
  sourcemap: { server: false, client: false },
  nitro: {
    // Only three static shells are generated. No disk cache or Windows file: driver is needed.
    storage: { 'internal:nuxt:prerender': { driver: 'memory' } },
    prerender: { crawlLinks: false, routes: ['/'] }
  }
})
