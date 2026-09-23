import { defineConfig, devices, type PlaywrightTestConfig, type ReporterDescription } from '@playwright/test'
import dotenv from 'dotenv'
import os from 'node:os'
import path from 'path'

// Monorepo path aliases (`@uniswap/sdk-core` → `packages/sdk-core/src`, `uniswap/*`, …) before any fixture import.
// Also applied via `playwright/with-module-aliases.cjs` for CLI entry; config load must not rely on NODE_OPTIONS alone.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS alias bootstrap must run before ESM imports
require('./playwright/register-module-aliases.cjs')

import { PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS, SWAP_E2E_PAGE_READY_TIMEOUT_MS } from './src/playwright/fixtures/e2eTimeouts'
import { readReactAppEnvVar } from '../../packages/utilities/src/environment/reactAppRuntimeEnv'

// 与 cracoNodeEnv / run-anvil-fork.mjs 一致：defaults → .env → .env.local（后者覆盖前者；shell 已 export 的键不被 defaults 覆盖）
if (process.env.CI !== 'true') {
  const repoRoot = path.resolve(__dirname, '../..')
  dotenv.config({ path: path.join(repoRoot, '.env.defaults'), override: false })
  dotenv.config({ path: path.join(repoRoot, '.env'), override: true })
  dotenv.config({ path: path.join(repoRoot, '.env.local'), override: true })
}

const { ensurePlaywrightLoopbackBypassesProxy } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- shared with playwright-global-setup.mjs
  require('./playwright/e2e-local-proxy-bypass.mjs') as typeof import('./playwright/e2e-local-proxy-bypass.mjs')
ensurePlaywrightLoopbackBypassesProxy()

const envBaseURL = (readReactAppEnvVar('REACT_APP_DOMAIN') || process.env.DOMAIN || 'http://localhost:3000').replace(
  /\/$/,
  '',
)

/**
 * 与 `outputDir` 同目录，便于 CI / 本地统一收集；路径相对本文件（非 `src/playwright/`）。
 * 单次运行日记（对齐 smart-order-router `.tmp`）：`.tmp/playwright/<run-type>/<timestamp>/`。
 * Cypress 稳定报告在 `test-results/cypress/`。详见 `docs/E2E-artifacts.md`。
 */
const playwrightTestResultsDir = path.join(__dirname, 'test-results')
const playwrightJsonReportPath = path.join(playwrightTestResultsDir, 'results.json')
const playwrightJunitReportPath = path.join(playwrightTestResultsDir, 'results.xml')

/** JSON/JUnit + run diary + 自定义 exit reporter（须为单元素元组，见 ReporterDescription） */
const playwrightJsonJunitAndExitReporters: ReporterDescription[] = [
  ['json', { outputFile: playwrightJsonReportPath }],
  ['junit', { outputFile: playwrightJunitReportPath }],
  ['./playwright-run-diary-reporter.mjs'],
  ['./playwright-exit-reporter.mjs'],
]

/** 已手动 `yarn start` 时不让 Playwright 再起 dev server */
const skipWebServer =
  process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' || process.env.PLAYWRIGHT_SKIP_WEB_SERVER === 'true'

/** 已手动起后端时不让 Playwright 再起 backend */
const skipBackend =
  process.env.PLAYWRIGHT_SKIP_BACKEND === '1' || process.env.PLAYWRIGHT_SKIP_BACKEND === 'true'

/** 冒烟 / 无链上用例时不启动 Anvil（见 playwright:smoke） */
const skipAnvil =
  process.env.PLAYWRIGHT_SKIP_ANVIL === '1' || process.env.PLAYWRIGHT_SKIP_ANVIL === 'true'

// webServer plugin setup runs before reporter onBegin — init run diary at config load so stack logs mirror.
const { ensurePlaywrightRunDiaryInitialized } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- shared with playwright-global-setup.mjs (CJS ESM interop)
  require('./playwright/run-diary.cjs') as typeof import('./playwright/run-diary.cjs')
ensurePlaywrightRunDiaryInitialized()

// eslint-disable-next-line @typescript-eslint/no-require-imports -- shared with playwright-global-setup.mjs (CJS ESM interop)
const resolveE2eUrls = require('./playwright/resolve-e2e-urls.mjs') as typeof import('./playwright/resolve-e2e-urls.mjs')

const {
  resolveBackendHealthUrl,
  resolvePlaywrightFrontendBaseURL,
  resolvePlaywrightFrontendReadyUrl,
  resolvePlaywrightWebServerAnvilTimeoutMs,
  resolvePlaywrightWebServerBackendTimeoutMs,
  resolvePlaywrightWebServerFrontendTimeoutMs,
  shouldReusePlaywrightE2eServers,
  shouldUsePlaywrightProductionFrontend,
  resolveAnvilE2eReadyUrl,
} = resolveE2eUrls

/** Anvil / backend / frontend reuse when probes pass; cold: `PLAYWRIGHT_REUSE_SERVERS=0` or CI. */
const reuseAnvilOnLocal = shouldReusePlaywrightE2eServers()
const reuseBackendFrontend = shouldReusePlaywrightE2eServers()

/** 测试访问的 origin；与 REACT_APP_DOMAIN / setupProxy 端口一致（默认 3000），避免 localhost ↔ 127.0.0.1 跨源。 */
const baseURL = resolvePlaywrightFrontendBaseURL(skipWebServer, envBaseURL)

type WebServerEntry = {
  // Metadata for Playwright 1.49+; terminal prefix stays `[WebServer]`. Real labels come from
  //  `serviceName` in `playwright/start-*-e2e.mjs` (`[Anvil]` / `[Backend]` / `[Frontend]`). 
  name: string
  command: string
  cwd?: string
  /** HTTP readiness probe; Anvil uses `GET :18545/ready` after wallet prepare (not TCP :8545 alone). */
  url?: string
  port?: number
  reuseExistingServer: boolean
  timeout: number
  stdout: 'pipe' | 'ignore'
  stderr: 'pipe' | 'ignore'
}

/**
 * 后端 + 前端均由 webServer 管理：子进程 stdout/stderr 会混排到跑 playwright 的终端（自动观察）。
 * 更细 WebServer 调试：环境变量 DEBUG=pw:webserver*
 */
function buildWebServers(): WebServerEntry | WebServerEntry[] | undefined {
  const entries: WebServerEntry[] = []

  // Plugin setup runs before globalSetup — Anvil must finish wallet prepare before backend hammers fork RPC.
  if (!skipAnvil) {
    entries.push({
      name: 'Anvil',
      command: 'node playwright/start-anvil-e2e.mjs',
      cwd: path.resolve(__dirname),
      url: resolveAnvilE2eReadyUrl(),
      reuseExistingServer: reuseAnvilOnLocal,
      timeout: resolvePlaywrightWebServerAnvilTimeoutMs(),
      stdout: 'pipe',
      stderr: 'ignore',
    })
  }

  if (!skipBackend) {
    entries.push({
      name: 'Backend',
      command: 'node playwright/start-backend-e2e.mjs',
      cwd: path.resolve(__dirname),
      url: resolveBackendHealthUrl(),
      reuseExistingServer: reuseBackendFrontend,
      timeout: resolvePlaywrightWebServerBackendTimeoutMs(),
      // Wrapper emits phased readiness lines; backend logs via winston File → run diary (mirrorOutput:false).
      stdout: 'pipe',
      stderr: 'ignore',
    })
  }

  if (!skipWebServer) {
    const productionBuild = shouldUsePlaywrightProductionFrontend()
    entries.push({
      name: productionBuild ? 'FrontendProduction' : 'Frontend',
      command: productionBuild
        ? 'node playwright/start-frontend-production-e2e.mjs'
        : 'node playwright/start-frontend-e2e.mjs',
      cwd: path.resolve(__dirname),
      url: resolvePlaywrightFrontendReadyUrl(baseURL),
      reuseExistingServer: reuseBackendFrontend,
      timeout: resolvePlaywrightWebServerFrontendTimeoutMs(),
      stdout: 'pipe',
      stderr: 'ignore',
    })
  }

  if (entries.length === 0) {
    return undefined
  }
  if (entries.length === 1) {
    return entries[0]
  }
  return entries
}

const webServer = buildWebServers()

/**
 * WEB-7311: Parallel workers. Override with `PLAYWRIGHT_WORKERS` (positive integer or percentage, e.g. `50%`).
 * Windows 本地默认 1：`testWithAnvil` 串行锁 + 多 worker 易超时；4 worker 还会压垮 webpack dev server (:3000)。
 * 非 Windows 本地 / CI 默认最多 4 worker。
 */
function resolvePlaywrightWorkers(): number | string {
  const raw = process.env.PLAYWRIGHT_WORKERS?.trim()
  if (raw) {
    if (/^\d+%$/.test(raw)) {
      return raw
    }
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0) {
      return n
    }
  }
  if (process.env.CI !== 'true' && process.platform === 'win32') {
    return 1
  }
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length
  return Math.max(1, Math.min(4, Math.floor(cores / 2)))
}

/**
 * Default (local + CI): run the full selected set; do not stop on the first failure.
 * Opt in to fail-fast with `PLAYWRIGHT_MAX_FAILURES=1` (or any positive count).
 * `0` / `unlimited` / unset → no cap.
 */
function resolvePlaywrightMaxFailures(): number | undefined {
  const raw = process.env.PLAYWRIGHT_MAX_FAILURES?.trim()
  if (raw === undefined || raw === '' || raw === '0' || raw === 'unlimited') {
    return undefined
  }
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** 本地默认 list：与 webServer 日志同屏；勿叠加 `line` reporter（Windows 上会 `[1A[2K` 重绘导致每条 webServer 日志看似重复）。 */
function resolvePlaywrightReporter(): PlaywrightTestConfig['reporter'] {
  if (process.env.CI === 'true' && process.env.REPORT_TO_SLACK) {
    return [['blob', 'list'] as ReporterDescription, ...playwrightJsonJunitAndExitReporters]
  }
  return [['list'], ...playwrightJsonJunitAndExitReporters]
}

/** Opt-in MV3 `--load-extension` suite (`yarn playwright:test:extension-passkey`). */
const enableExtensionProject =
  process.env.PLAYWRIGHT_EXTENSION_E2E === '1' || process.env.PLAYWRIGHT_EXTENSION_E2E === 'true'

export default defineConfig({
  /** Monorepo path aliases (`@uniswap/sdk-core` → packages/sdk-core/src, `playwright/fixtures`, …). */
  tsconfig: './playwright/tsconfig.json',
  testDir: './src',
  testMatch: '**/*.e2e.test.ts',
  globalSetup: './playwright-global-setup.mjs',
  globalTeardown: './playwright-global-teardown.mjs',
  /**
   * Anvil cross-process lock serializes `testWithAnvil` across workers; queue wait counts toward this limit.
   * 90s was routinely exceeded locally with multiple workers.
   */
  timeout: PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS,
  workers: resolvePlaywrightWorkers(),
  fullyParallel: true,
  /**
   * Default: finish the whole run (failures recorded in diary / JUnit). Fail-fast: `PLAYWRIGHT_MAX_FAILURES=1`.
   */
  maxFailures: resolvePlaywrightMaxFailures(),
  /**
   * Flag files larger than a cold swap+connect page budget. One Connect→Modal spec (~15–40s) is
   * expected production path — do not treat it as a split signal (former short=30s threshold did).
   * Aggregates above {@link SWAP_E2E_PAGE_READY_TIMEOUT_MS} should still be split (WalletDropdown pattern).
   */
  reportSlowTests: { max: 5, threshold: SWAP_E2E_PAGE_READY_TIMEOUT_MS },
  reporter: resolvePlaywrightReporter(),
  ...(webServer ? { webServer } : {}),
  use: {
    screenshot: 'off',
    // Windows: video finalize during context teardown has hung ~3.4h after soft timeout.
    // Opt in with PLAYWRIGHT_VIDEO=1; keep trace for failure forensics.
    video:
      process.env.PLAYWRIGHT_VIDEO === '1' || process.env.PLAYWRIGHT_VIDEO === 'true'
        ? 'retain-on-failure'
        : 'off',
    trace: 'retain-on-failure',
    /** Fail closed on hung navigations (do not wait beyond the per-test budget). */
    navigationTimeout: PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS,
    baseURL,
    headless: true,
    extraHTTPHeaders: {
      origin: baseURL,
    },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /.*\.extension\.e2e\.test\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    ...(enableExtensionProject
      ? [
          {
            /** MV3 `--load-extension` + popup: headed Chromium only; not part of default suite. */
            name: 'chromium-extension',
            testMatch: /.*\.extension\.e2e\.test\.ts$/,
            use: {
              ...devices['Desktop Chrome'],
              channel: 'chromium' as const,
              headless: false,
            },
          },
        ]
      : []),
  ],
  outputDir: './test-results',
})
