import { defineConfig, devices, type PlaywrightTestConfig, type ReporterDescription } from '@playwright/test'
import dotenv from 'dotenv'
import os from 'node:os'
import path from 'path'
import { readReactAppEnvVar } from '../../packages/utilities/src/environment/reactAppRuntimeEnv'

// 与全仓一致：仅从 monorepo 根 .env.defaults 加载（apps/web -> ../../）
if (process.env.CI !== 'true') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env.defaults'), override: false })
}

const envBaseURL = (readReactAppEnvVar('REACT_APP_DOMAIN') || process.env.DOMAIN || 'http://localhost:3000').replace(
  /\/$/,
  '',
)

/** 与 `outputDir` 同目录，便于 CI / 本地统一收集；路径相对本文件，避免从 monorepo 根跑命令时写错目录 */
const playwrightTestResultsDir = path.join(__dirname, 'test-results')
const playwrightJsonReportPath = path.join(playwrightTestResultsDir, 'results.json')
const playwrightJunitReportPath = path.join(playwrightTestResultsDir, 'results.xml')

/** JSON/JUnit + 自定义 exit reporter（须为单元素元组，见 ReporterDescription） */
const playwrightJsonJunitAndExitReporters: ReporterDescription[] = [
  ['json', { outputFile: playwrightJsonReportPath }],
  ['junit', { outputFile: playwrightJunitReportPath }],
  ['./playwright-exit-reporter.mjs'],
]

/** 已手动 `yarn start` 时不让 Playwright 再起 dev server */
const skipWebServer =
  process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' || process.env.PLAYWRIGHT_SKIP_WEB_SERVER === 'true'

/** 已手动起后端时不让 Playwright 再起 backend */
const skipBackend =
  process.env.PLAYWRIGHT_SKIP_BACKEND === '1' || process.env.PLAYWRIGHT_SKIP_BACKEND === 'true'

const backendPortRaw = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
const backendPort = Number.isFinite(backendPortRaw) && backendPortRaw > 0 ? backendPortRaw : 4000
const backendRoot = path.resolve(__dirname, '../../backend')
const reuseServers = process.env.CI !== 'true'

/**
 * 与 setupProxy / .env.defaults 一致：前端默认 PORT=3000；完整后端 :4000（BACKEND_PORT）。
 * 链上 `/api/rpc` 默认经 setupProxy 指向同一完整后端；仅当显式设置 REACT_APP_DEV_RPC_STUB_URL 时才拆到 rpc-stub。
 * 仅当本机 :3000 已被占用时再设 `PLAYWRIGHT_WEB_PORT=3099`（或任意空闲端口）。
 */
function resolvePlaywrightFrontendPort(): number {
  const raw = process.env.PLAYWRIGHT_WEB_PORT?.trim()
  if (raw) {
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0 && n <= 65535) {
      return n
    }
  }
  const fromEnv = Number.parseInt(process.env.PORT || '3000', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0 && fromEnv <= 65535) {
    return fromEnv
  }
  return 3000
}

const playwrightFrontendPort = resolvePlaywrightFrontendPort()

/** 测试访问的 origin：自起 dev server 时必须与下面 `PORT=` 一致 */
const baseURL = skipWebServer ? envBaseURL : `http://localhost:${playwrightFrontendPort}`

type WebServerEntry = {
  /** Playwright 日志前缀，双 webServer 时区分后端 / 前端（默认全是 [WebServer] 难读） */
  name: string
  command: string
  cwd?: string
  url: string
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

  if (!skipBackend) {
    // 与 Playwright 起的 dev server 同 origin；PORT 与后端日志里的「前端端口」一致（默认 3000）。
    const backendEnv =
      skipWebServer ?
        'cross-env SKIP_CACHE_WARMUP=true DISABLE_CACHE=true'
      : `cross-env SKIP_CACHE_WARMUP=true DISABLE_CACHE=true PORT=${playwrightFrontendPort} META_PAGE_BASE_URL=${baseURL} DOMAIN=${baseURL} REACT_APP_DOMAIN=${baseURL}`
    entries.push({
      name: 'Backend',
      command: `${backendEnv} yarn dev:simple`,
      cwd: backendRoot,
      url: `http://127.0.0.1:${backendPort}/health`,
      reuseExistingServer: reuseServers,
      timeout: 360_000,
      stdout: 'pipe',
      stderr: 'pipe',
    })
  }

  if (!skipWebServer) {
    entries.push({
      name: 'Frontend',
      command: `cross-env BROWSER=none PLAYWRIGHT_E2E=1 PORT=${playwrightFrontendPort} REACT_APP_DOMAIN=${baseURL} DOMAIN=${baseURL} yarn start`,
      url: baseURL,
      reuseExistingServer: reuseServers,
      timeout: 600_000,
      stdout: 'pipe',
      stderr: 'pipe',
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
 * 本地默认与 CI 相同上限（最多 4）：`testWithAnvil` 串行锁 + 多 worker 排队易超过单测 30s → “setting up anvil” 超时。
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
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length
  return Math.max(1, Math.min(4, Math.floor(cores / 2)))
}

/** 本地默认 list + line：用例逐条刷在终端，和后端 webServer 日志一起看数据流；始终写入 JSON + JUnit 到 test-results/ */
function resolvePlaywrightReporter(): PlaywrightTestConfig['reporter'] {
  if (process.env.CI === 'true' && process.env.REPORT_TO_SLACK) {
    return [['blob', 'list'] as ReporterDescription, ...playwrightJsonJunitAndExitReporters]
  }
  if (process.env.CI === 'true') {
    return [['list'], ...playwrightJsonJunitAndExitReporters]
  }
  return [['list'], ['line'], ...playwrightJsonJunitAndExitReporters]
}

export default defineConfig({
  testDir: './src',
  testMatch: '**/*.e2e.test.ts',
  globalSetup: './playwright-global-setup.mjs',
  globalTeardown: './playwright-global-teardown.mjs',
  /**
   * Anvil cross-process lock serializes `testWithAnvil` across workers; queue wait counts toward this limit.
   * 90s was routinely exceeded locally with multiple workers.
   */
  timeout: 180_000,
  workers: resolvePlaywrightWorkers(),
  fullyParallel: true,
  reporter: resolvePlaywrightReporter(),
  ...(webServer ? { webServer } : {}),
  use: {
    screenshot: 'off',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    baseURL,
    headless: true,
    extraHTTPHeaders: {
      origin: baseURL,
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
