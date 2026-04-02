import { defineConfig, devices } from '@playwright/test'
import dotenv from 'dotenv'
import path from 'path'

// 与全仓一致：仅从 monorepo 根 .env.defaults 加载（apps/web -> ../../）
if (process.env.CI !== 'true') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env.defaults'), override: false })
}

const domain = process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://localhost:3000'

export default defineConfig({
  testDir: './src',
  testMatch: '**/*.e2e.test.ts',
  // TODO: WEB-7311 - Increase number of workers
  workers: 1,
  fullyParallel: true,
  reporter: process.env.CI && process.env.REPORT_TO_SLACK ? [['blob', 'list']] : 'list',
  use: {
    screenshot: 'off',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    baseURL: domain,
    headless: true,
    extraHTTPHeaders: {
      origin: domain,
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  outputDir: './test-results',
})
