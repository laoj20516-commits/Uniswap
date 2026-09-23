/**
 * Playwright webServer: production CRA build + Pages middleware static server.
 *
 * - Same bundle as Cloudflare Pages: relative `/api/trading`, `/v1/graphql`, … (no setupProxy).
 * - `production-pages-static-server.mjs` mirrors `functions/_middleware.ts` → Node backend :4000.
 * - Bakes REACT_APP_PLAYWRIGHT_E2E=1 + Anvil RPC at build time (mock wallet + fork reads).
 * - Readiness: GET / (static shell) + backend /health (see e2e-stack-readiness-reporter).
 *
 * Prefer pre-build: `yarn playwright:build:e2e-production` then PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import { startE2eStackReadinessReporter } from './e2e-stack-readiness-reporter.mjs'
import { resolveNodePackageScript, spawnLongRunningProcess, stripPlaywrightNodeOptions } from './e2e-process-utils.mjs'
import { buildProductionE2eEnv } from './production-e2e-build-env.mjs'
import { resolveBackendHealthUrl, resolvePlaywrightFrontendPort } from './resolve-e2e-urls.mjs'

ensurePlaywrightLoopbackBypassesProxy()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const buildIndexPath = path.join(webAppRoot, 'build', 'index.html')
const staticServerScript = path.join(__dirname, 'production-pages-static-server.mjs')

const frontendPort = resolvePlaywrightFrontendPort()
const baseURL = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || `http://localhost:${frontendPort}`).replace(
  /\/$/,
  '',
)

const reuseBuild =
  process.env.PLAYWRIGHT_REUSE_PRODUCTION_BUILD === '1' ||
  process.env.PLAYWRIGHT_REUSE_PRODUCTION_BUILD === 'true'

if (reuseBuild && !fs.existsSync(buildIndexPath)) {
  console.error(
    '[FrontendProduction] PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1 but build/index.html is missing. Run: yarn playwright:build:e2e-production',
  )
  process.exit(1)
}

if (!reuseBuild) {
  const cracoCli = resolveNodePackageScript(webAppRoot, '@craco/craco', 'dist/bin/craco.js')
  const build = spawnSync(cracoCli.command, [...cracoCli.args, 'build'], {
    cwd: webAppRoot,
    env: buildProductionE2eEnv(),
    stdio: 'inherit',
  })
  if (build.status !== 0) {
    process.exit(build.status ?? 1)
  }
  if (!fs.existsSync(buildIndexPath)) {
    console.error(`[FrontendProduction] craco build finished but ${buildIndexPath} is missing`)
    process.exit(1)
  }
}

startE2eStackReadinessReporter({
  serviceName: 'FrontendProduction',
  probes: [
    { label: 'shell', url: `${baseURL}/`, required: true },
    { label: 'backend-health', url: resolveBackendHealthUrl(), required: true },
  ],
})

spawnLongRunningProcess({
  label: 'playwright/start-frontend-production-e2e',
  serviceName: 'FrontendProduction',
  cwd: webAppRoot,
  command: process.execPath,
  args: [staticServerScript],
  env: stripPlaywrightNodeOptions({
    ...process.env,
    NODE_ENV: 'development',
    ...buildProductionE2eEnv(),
  }),
})
