/**
 * Playwright globalSetup：manual-server health probes when SKIP_* is set.
 * Anvil :8545 is started by the first webServer entry (playwright/start-anvil-e2e.mjs) so it
 * binds before backend/frontend plugins — not here (plugin setup runs before globalSetup).
 */
import { chromium } from '@playwright/test'
import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  probeHttpOk,
  resolveBackendHealthUrl,
  resolvePlaywrightFrontendBaseURL,
  resolvePlaywrightFrontendReadyUrl,
  resolvePlaywrightWebServerAnvilTimeoutMs,
  resolveAnvilE2eReadyUrl,
} from './playwright/resolve-e2e-urls.mjs'
import { ensurePlaywrightLoopbackBypassesProxy } from './playwright/e2e-local-proxy-bypass.mjs'
import { ensurePlaywrightRunDiaryInitialized } from './playwright/run-diary.cjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const monorepoRoot = path.resolve(__dirname, '..', '..')

if (process.env.CI !== 'true') {
  dotenv.config({ path: path.join(monorepoRoot, '.env.defaults'), override: false })
  dotenv.config({ path: path.join(monorepoRoot, '.env'), override: true })
  dotenv.config({ path: path.join(monorepoRoot, '.env.local'), override: true })
}
ensurePlaywrightLoopbackBypassesProxy()

const envBaseURL = (
  process.env.REACT_APP_DOMAIN ||
  process.env.DOMAIN ||
  'http://127.0.0.1:3000'
).replace(/\/$/, '')

const MANUAL_SERVER_PROBE_MS = 15_000
const PLAYWRIGHT_E2E_FRONTEND_START =
  'yarn workspace @uniswap/interface playwright:e2e:frontend  (REACT_APP_PLAYWRIGHT_E2E=1 + mock connector + diagnostics hook)'

async function assertPlaywrightE2eFrontendBundle(frontendURL) {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.addInitScript(() => {
      globalThis.__playwright__binding__ = true
    })
    await page.goto(`${frontendURL}/swap?eagerlyConnect=false`, {
      waitUntil: 'domcontentloaded',
      timeout: 120_000,
    })
    const hasHook = await page.evaluate(
      () =>
        typeof globalThis.__playwrightReadWagmiConnectDiagnostics__ === 'function' &&
        typeof globalThis.__playwrightReadE2eTraces__ === 'function',
    )
    if (!hasHook) {
      throw new Error(
        `[playwright-global-setup] Frontend at ${frontendURL} is reachable but missing Playwright E2E bundle (diagnostics hook).\n` +
          `  Do not use plain \`yarn start\` for wallet E2E — mock connector and wagmi diagnostics require compile-time env.\n` +
          `  Start: ${PLAYWRIGHT_E2E_FRONTEND_START}\n` +
          `  Or unset PLAYWRIGHT_SKIP_WEB_SERVER to let Playwright start the E2E frontend webServer.`,
      )
    }
    console.log('[playwright-global-setup] Playwright E2E frontend bundle OK (wagmi + trace diagnostics hooks present)')
  } finally {
    await browser.close()
  }
}

async function assertAnvilPreparedForE2e() {
  const skipAnvil =
    process.env.PLAYWRIGHT_SKIP_ANVIL === '1' || process.env.PLAYWRIGHT_SKIP_ANVIL === 'true'
  if (skipAnvil) {
    return
  }
  const readyUrl = resolveAnvilE2eReadyUrl()
  const timeoutMs = resolvePlaywrightWebServerAnvilTimeoutMs()
  const ok = await probeHttpOk(readyUrl, timeoutMs)
  if (!ok) {
    throw new Error(
      `[playwright-global-setup] Anvil prepare not ready at ${readyUrl}.\n` +
        '  Wallet prepare (fund + Permit2 snapshot) must finish before swap E2E.\n' +
        '  If logs show `prepareAnvilTestWallets failed` / `historical state ... is not available`, upstream fork RPC lacks archive at the pinned block — Anvil will try the next fork-url.\n' +
        '  Restart: yarn workspace @uniswap/interface playwright:cleanup && yarn workspace @uniswap/interface playwright:test:permit2',
    )
  }
  console.log('[playwright-global-setup] Anvil prepare ready at', readyUrl)
}

async function assertManualServersReachable() {
  const skipWebServer =
    process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' || process.env.PLAYWRIGHT_SKIP_WEB_SERVER === 'true'
  const skipBackend =
    process.env.PLAYWRIGHT_SKIP_BACKEND === '1' || process.env.PLAYWRIGHT_SKIP_BACKEND === 'true'

  if (skipWebServer) {
    const frontendURL = resolvePlaywrightFrontendBaseURL(true, envBaseURL)
    const frontendReadyUrl = resolvePlaywrightFrontendReadyUrl(frontendURL)
    const ok = await probeHttpOk(frontendReadyUrl, MANUAL_SERVER_PROBE_MS)
    if (!ok) {
      throw new Error(
        `[playwright-global-setup] Frontend stack not ready at ${frontendReadyUrl} (PLAYWRIGHT_SKIP_WEB_SERVER=1).\n` +
          `  webpack may be up while backend :4000 is still starting — wait for GET ${frontendReadyUrl} → 200.\n` +
          `  Start: ${PLAYWRIGHT_E2E_FRONTEND_START}\n` +
          `  Or unset PLAYWRIGHT_SKIP_WEB_SERVER to let Playwright start the E2E frontend webServer.`,
      )
    }
    console.log('[playwright-global-setup] Frontend stack ready at', frontendReadyUrl)
    await assertPlaywrightE2eFrontendBundle(frontendURL)
  }

  if (skipBackend) {
    const healthUrl = resolveBackendHealthUrl()
    const ok = await probeHttpOk(healthUrl, MANUAL_SERVER_PROBE_MS)
    if (!ok) {
      throw new Error(
        `[playwright-global-setup] Backend not reachable at ${healthUrl} (PLAYWRIGHT_SKIP_BACKEND=1).\n` +
          `  Start: yarn workspace backend dev:lean\n` +
          `  Or unset PLAYWRIGHT_SKIP_BACKEND to let Playwright start the backend.`,
      )
    }
    console.log('[playwright-global-setup] Backend reachable at', healthUrl)
  }
}

export default async function globalSetup() {
  await assertAnvilPreparedForE2e()
  await assertManualServersReachable()
  const diary = ensurePlaywrightRunDiaryInitialized()
  if (diary?.runDir) {
    return {
      env: {
        PLAYWRIGHT_RUN_DIR: diary.runDir,
      },
    }
  }
  return undefined
}
