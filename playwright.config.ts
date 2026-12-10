import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/frontend',
  workers: 1,
  timeout: 35000,
  use: {
    baseURL: 'http://localhost:5187',
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    viewport: { width: 1366, height: 900 },
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer:
    process.env.AAC_UI_COMPOSE === '1'
      ? undefined
      : {
          command: 'npm run dev -- --host localhost --port 5187 --strictPort',
          url: 'http://localhost:5187',
          env: { API_PROXY_TARGET: 'http://127.0.0.1:3187' },
          reuseExistingServer: false,
          timeout: 30000,
        },
})
