import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /.*\.spec\.mjs$/,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['json', { outputFile: 'evidence/playwright-results.json' }]],
  use: { headless: true, browserName: 'chromium', trace: 'retain-on-failure' },
  outputDir: 'evidence/playwright-artifacts',
});
