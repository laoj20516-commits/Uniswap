#!/usr/bin/env node
/**
 * Local Playwright entry — requires a warm dev E2E stack (official iteration path).
 *
 * Terminal 1: `yarn playwright:e2e:stack` → `[Frontend] stack readiness OK`
 * Terminal 2: `yarn playwright:preflight:stack` then `yarn playwright:test …`
 * (alias: `playwright:test:reuse-stack`). Cold boot: `playwright:test:cold`.
 *
 * CI / explicit cold / production parity bypass warm reuse (see package.json scripts).
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import {
  E2E_OFFICIAL_PREFLIGHT_PROBE_MS,
  printOfficialWarmStackNotReady,
} from './e2e-official-stack-flow.mjs'
import {
  probeHttpOk,
  resolvePlaywrightFrontendBaseURL,
  resolvePlaywrightFrontendReadyUrl,
  resolvePlaywrightFrontendPort,
} from './resolve-e2e-urls.mjs'
import { createRequire } from 'node:module'

ensurePlaywrightLoopbackBypassesProxy()

const require = createRequire(import.meta.url)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const withModuleAliases = path.join(__dirname, 'with-module-aliases.cjs')
const args = process.argv.slice(2)

/** @param {string | undefined} raw @returns {boolean} */
function isFalseEnv(raw) {
  return raw === '0' || raw === 'false'
}

/** @param {Record<string, string | undefined>} [extraEnv] */
function spawnPlaywright(extraEnv = {}) {
  const result = spawnSync(process.execPath, [withModuleAliases, 'test', ...args], {
    cwd: webAppRoot,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
    windowsHide: true,
  })
  process.exit(result.status ?? 1)
}

async function main() {
  if (process.env.CI === 'true' || isFalseEnv(process.env.PLAYWRIGHT_REUSE_SERVERS)) {
    spawnPlaywright({})
    return
  }

  const envBaseURL = (
    process.env.REACT_APP_DOMAIN ||
    process.env.DOMAIN ||
    `http://localhost:${resolvePlaywrightFrontendPort()}`
  ).replace(/\/$/, '')
  const baseURL = resolvePlaywrightFrontendBaseURL(false, envBaseURL)
  const readyUrl = resolvePlaywrightFrontendReadyUrl(baseURL)
  const stackReady = await probeHttpOk(readyUrl, E2E_OFFICIAL_PREFLIGHT_PROBE_MS)

  if (!stackReady) {
    printOfficialWarmStackNotReady(readyUrl)
    process.exit(1)
  }

  console.log(
    '[playwright/run-playwright-local] Warm E2E stack at %s — reusing servers (skip webServer boot).',
    readyUrl,
  )

  /**
   * Official Terminal 2 contract: inject the same PLAYWRIGHT_RUN_DIR the stack backend sticky-bound.
   * Pointer is cross-terminal fallback; when env and pointer disagree, pointer (live stack) wins.
   */
  const monorepoRoot = path.resolve(webAppRoot, '..', '..')
  const runDiaryPathUtil = require(path.join(monorepoRoot, 'packages/utilities/src/e2e/runDiaryPath.cjs'))
  const warmDiary = runDiaryPathUtil.resolveWarmStackPlaywrightRunDir(
    {
      ...process.env,
      PLAYWRIGHT_REUSE_SERVERS: '1',
      PLAYWRIGHT_SKIP_ANVIL: '1',
      PLAYWRIGHT_SKIP_BACKEND: '1',
      PLAYWRIGHT_SKIP_WEB_SERVER: '1',
    },
    monorepoRoot,
  )
  if (!warmDiary) {
    console.error(
      '[playwright/run-playwright-local] No stack run diary (PLAYWRIGHT_RUN_DIR / .current-run-dir). ' +
        'Start Terminal 1 with `yarn playwright:e2e:stack` first — warm reuse must not create a second diary.',
    )
    process.exit(1)
  }
  if (warmDiary.ignoredStaleEnv) {
    console.warn(
      '[playwright/run-playwright-local] Ignoring stale PLAYWRIGHT_RUN_DIR (%s); using stack pointer %s',
      warmDiary.ignoredStaleEnv,
      warmDiary.runDir,
    )
  }
  console.log('[playwright/run-playwright-local] Sharing stack run diary: %s', warmDiary.runDir)

  spawnPlaywright({
    PLAYWRIGHT_REUSE_SERVERS: '1',
    PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP: '1',
    PLAYWRIGHT_SKIP_ANVIL: '1',
    PLAYWRIGHT_SKIP_BACKEND: '1',
    PLAYWRIGHT_SKIP_WEB_SERVER: '1',
    PLAYWRIGHT_RUN_DIR: warmDiary.runDir,
    // Local production closed loop: DUTCH_V2 live fill (cosigner+fill already on warm stack).
    // Explicit `UNISWAPX_E2E_LIVE_FILL=0` still disables; CI never hits this warm path.
    ...(process.env.UNISWAPX_E2E_LIVE_FILL === '0' || process.env.UNISWAPX_E2E_LIVE_FILL === 'false'
      ? {}
      : { UNISWAPX_E2E_LIVE_FILL: process.env.UNISWAPX_E2E_LIVE_FILL || '1' }),
  })
}

main().catch((err) => {
  console.error('[playwright/run-playwright-local]', err)
  process.exit(1)
})
