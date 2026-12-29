import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4181'
const useEdge =
  process.platform === 'win32' &&
  !existsSync(chromium.executablePath()) &&
  existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')

export default defineConfig({
  testDir: 'tests/browser',
  reporter: 'list',
  timeout: 22000,
  expect: { timeout: 6500 },
  workers: 2,
  use: {
    baseURL,
    channel: useEdge ? 'msedge' : undefined,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    colorScheme: 'light',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'off'
  },
  webServer: {
    command: 'node tests/preview.mjs --test',
    url: baseURL + '/h11/status',
    reuseExistingServer: false,
    timeout: 20000
  }
})
