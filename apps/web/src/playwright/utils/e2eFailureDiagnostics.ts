import fs from 'node:fs'
import path from 'node:path'
import type { APIRequestContext, TestInfo } from '@playwright/test'
import { resolvePlaywrightE2eReadyPath } from 'playwright/fixtures/e2eStackHealth'
import { E2E_STACK_READY_PROBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { resolvePlaywrightRunDiaryRunDir } from 'utilities/src/e2e/runDiaryPath'
import type { E2eJsonObject, E2eTraceSnapshot } from 'utilities/src/e2e/types'
import type { SwapE2eFormForensics } from 'utilities/src/e2e/swapForensics'
import {
  summarizeE2eReadyProbe,
  summarizeGraphqlRevalidate,
} from 'playwright/utils/failureDiagnosticsSummary'

export {
  summarizeE2eReadyProbe,
  summarizeGraphqlRevalidate,
  type E2eReadyProbeSummary,
  type GraphqlRevalidateSummary,
} from 'playwright/utils/failureDiagnosticsSummary'

/** Keep command list aligned with `playwright/e2e-official-stack-flow.mjs` → `buildOfficialFailureDiagnoseCommands`. */

export type E2eFailureDiagnosticsSnapshot = {
  capturedAt: string
  testTitle: string
  testFile: string
  runDiaryDir: string | null
  backendLogPath: string | null
  backendOrigin: string
  e2eReady: { status: number; body: string } | null
  health: { status: number; body: string } | null
  healthExplore: { status: number; body: string } | null
  configDiagnostics: E2eJsonObject | null
  playwrightTraceZip: string | null
  recommendedDiagnoseCommands: string[]
}

export type E2eFailureDiagnosticsFrontendTrace = {
  issueCount: number
  recentIssues: E2eTraceSnapshot['summary']['recentIssues']
  issues: E2eTraceSnapshot['issues']
  failedSwapTxHash?: string
  lastLiquidityIssueCode?: string
}

/** Failure diagnostics file after frontend trace enrichment (`captureE2eIssueTraceOnFailure`). */
export type E2eFailureDiagnosticsEnriched = E2eFailureDiagnosticsSnapshot & {
  swapFormForensics?: SwapE2eFormForensics
  liquidityFormForensics?: import('playwright/utils/liquidityFormForensics').LiquidityE2eFormForensics
  frontendTrace?: E2eFailureDiagnosticsFrontendTrace
}

function resolveBackendOrigin(): string {
  const port = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
  return `http://127.0.0.1:${Number.isFinite(port) && port > 0 ? port : 4000}`
}

function resolvePlaywrightTraceZip(testInfo: TestInfo): string | null {
  const zipPath = path.join(testInfo.outputDir, 'trace.zip')
  return fs.existsSync(zipPath) ? zipPath : null
}

function buildRecommendedDiagnoseCommands(traceZip: string | null): string[] {
  const commands = [
    'yarn workspace @uniswap/interface playwright:preflight:stack',
    'yarn workspace @uniswap/interface playwright:e2e:stack',
    'yarn workspace @uniswap/interface playwright:diagnose:stack',
    'yarn workspace @uniswap/interface playwright:diagnose:traces',
  ]
  if (traceZip) {
    commands.unshift(`yarn workspace @uniswap/interface playwright:diagnose:trace-failure "${traceZip}"`)
  } else {
    commands.unshift('yarn workspace @uniswap/interface playwright:diagnose:trace-failure')
  }
  return commands
}

function resolveSafeSpecFileName(testInfo: TestInfo): string {
  return testInfo.file.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^.*[\\/]/, '')
}

async function fetchText(
  request: APIRequestContext,
  url: string,
  timeoutMs = E2E_STACK_READY_PROBE_TIMEOUT_MS,
): Promise<{ status: number; body: string } | null> {
  try {
    const response = await request.get(url, { timeout: timeoutMs })
    const body = await response.text()
    return { status: response.status(), body: body.slice(0, 4000) }
  } catch (error) {
    return {
      status: 0,
      body: error instanceof Error ? error.message : String(error),
    }
  }
}

async function fetchJson(request: APIRequestContext, url: string): Promise<E2eJsonObject | null> {
  try {
    const response = await request.get(url, {
      timeout: E2E_STACK_READY_PROBE_TIMEOUT_MS,
      headers: { 'X-Internal': 'true' },
    })
    if (!response.ok()) {
      return {
        error: `HTTP ${response.status()}`,
        body: (await response.text()).slice(0, 2000),
      } satisfies E2eJsonObject
    }
    const body: E2eJsonObject = await response.json()
    return body
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    } satisfies E2eJsonObject
  }
}

/** Collect backend health + config diagnostics into run diary on test failure. */
export async function captureE2eFailureDiagnostics(
  request: APIRequestContext,
  testInfo: TestInfo,
): Promise<string | null> {
  if (testInfo.status === testInfo.expectedStatus) {
    return null
  }

  const runDir = resolvePlaywrightRunDiaryRunDir(process.env, path.resolve(__dirname, '..', '..', '..'))
  const backendOrigin = resolveBackendOrigin()
  const playwrightTraceZip = resolvePlaywrightTraceZip(testInfo)
  const e2eReadyPath = resolvePlaywrightE2eReadyPath()
  const snapshot: E2eFailureDiagnosticsSnapshot = {
    capturedAt: new Date().toISOString(),
    testTitle: testInfo.title,
    testFile: testInfo.file,
    runDiaryDir: runDir,
    backendLogPath: runDir ? path.join(runDir, 'logs', 'backend.log') : null,
    backendOrigin,
    // e2e-ready first: distinguishes blank wallet shell (stack not ready) from app bugs.
    e2eReady: await fetchText(request, e2eReadyPath),
    health: await fetchText(request, `${backendOrigin}/health`),
    healthExplore: await fetchText(request, `${backendOrigin}/health/explore`),
    // Real GraphQL ping — only with revalidate=true does the backend attach `revalidation`.
    configDiagnostics: await fetchJson(
      request,
      `${backendOrigin}/api/config/diagnostics?revalidate=true&origin=${encodeURIComponent(backendOrigin)}`,
    ),
    playwrightTraceZip,
    recommendedDiagnoseCommands: buildRecommendedDiagnoseCommands(playwrightTraceZip),
  }

  const graphqlRevalidate = summarizeGraphqlRevalidate(snapshot.configDiagnostics)
  const e2eReadyProbe = summarizeE2eReadyProbe(snapshot.e2eReady)

  if (!runDir) {
    // eslint-disable-next-line no-console -- E2E failure diagnostics for CI / local trace
    console.warn('[E2E diagnostics] PLAYWRIGHT_RUN_DIR unset; snapshot:', JSON.stringify(snapshot, null, 2))
    return null
  }

  const tracesDir = path.join(runDir, 'traces')
  fs.mkdirSync(tracesDir, { recursive: true })
  const fileName = `e2e-failure-diagnostics-${resolveSafeSpecFileName(testInfo)}-${testInfo.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.json`
  const filePath = path.join(tracesDir, fileName)
  fs.writeFileSync(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')

  // eslint-disable-next-line no-console -- E2E failure diagnostics for CI / local trace
  console.warn('[E2E diagnostics] Wrote failure diagnostics', {
    filePath,
    backendLogPath: snapshot.backendLogPath,
    playwrightTraceZip: snapshot.playwrightTraceZip,
    recommendedDiagnoseCommands: snapshot.recommendedDiagnoseCommands,
    e2eReadyStatus: snapshot.e2eReady?.status,
    e2eReadyProbe,
    healthStatus: snapshot.health?.status,
    healthExploreStatus: snapshot.healthExplore?.status,
    // Only report boolean ok when revalidation was actually run; never treat absence as failure.
    graphqlRevalidateOk: graphqlRevalidate.ok,
    graphqlRevalidate,
  })

  return filePath
}
