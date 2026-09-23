/**
 * Playwright globalTeardown.
 * Anvil lifecycle is owned by the Anvil webServer entry (playwright/start-anvil-e2e.mjs).
 * When not reusing servers, free stack ports so the next run does not inherit orphan node/tsx trees.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function shouldCleanupStack() {
  if (process.env.PLAYWRIGHT_E2E_CLEANUP_ON_TEARDOWN === '0') {
    return false
  }
  if (process.env.PLAYWRIGHT_E2E_CLEANUP_ON_TEARDOWN === '1') {
    return true
  }
  const reuse =
    process.env.PLAYWRIGHT_REUSE_SERVERS === '1' ||
    process.env.PLAYWRIGHT_REUSE_SERVERS === 'true' ||
    (process.env.PLAYWRIGHT_REUSE_SERVERS !== '0' &&
      process.env.PLAYWRIGHT_REUSE_SERVERS !== 'false' &&
      process.env.CI !== 'true')
  return !reuse
}

export default async function globalTeardown() {
  if (!shouldCleanupStack()) {
    return
  }
  const scriptPath = path.resolve(__dirname, 'playwright/cleanup-e2e-stack.mjs')
  spawnSync(process.execPath, [scriptPath], {
    stdio: 'inherit',
    env: process.env,
    windowsHide: true,
  })
}
