import fs from 'node:fs'
import path from 'node:path'
import type { APIRequestContext, Page, TestInfo } from '@playwright/test'
import type { E2eTraceSnapshot } from 'tracing/e2eTraceCollector.types'
import { captureE2eFailureDiagnostics, type E2eFailureDiagnosticsEnriched } from 'playwright/utils/e2eFailureDiagnostics'
import { inspectAnvilSwapTxReceipt } from 'playwright/utils/e2eAnvilSwapTxReceipt'
import { readSwapFormForensicsFromPage } from 'playwright/utils/swapFormForensics'
import { readLiquidityFormForensicsFromPage } from 'playwright/utils/liquidityFormForensics'
import type { SwapE2eFormForensics } from 'utilities/src/e2e/swapForensics'
import type { LiquidityE2eFormForensics } from 'playwright/utils/liquidityFormForensics'
import { mergeE2eJsonObjects } from 'utilities/src/e2e/jsonObject'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import {
  resolvePlaywrightRunDiaryRunDir,
  resolveRepoRootFromCwd,
} from 'utilities/src/e2e/runDiaryPath'
import type { Hash } from 'viem'

export async function readE2eTraceSnapshotFromPage(page: Page): Promise<E2eTraceSnapshot | null> {
  try {
    return await page.evaluate<E2eTraceSnapshot | null>(() => {
      const read = window.__playwrightReadE2eTraces__
      if (typeof read !== 'function') {
        return null
      }
      return read()
    })
  } catch {
    return null
  }
}

export async function fetchE2eTraceSnapshotFromDevProxy(
  request: APIRequestContext,
  baseURL: string,
): Promise<E2eTraceSnapshot | null> {
  try {
    const response = await request.get(`${baseURL.replace(/\/$/, '')}/__dev/e2e-traces`)
    if (!response.ok()) {
      return null
    }
    const body = (await response.json()) as {
      ok?: boolean
      spans?: E2eTraceSnapshot['spans']
      issues?: E2eTraceSnapshot['issues']
      summary?: E2eTraceSnapshot['summary']
    }
    if (!body.ok) {
      return null
    }
    return {
      timestamp: Date.now(),
      path: '(dev-proxy)',
      href: baseURL,
      gitCommitHash: null,
      spans: body.spans ?? [],
      issues: body.issues ?? [],
      measures: [],
      summary: body.summary ?? {
        spanCount: body.spans?.length ?? 0,
        issueCount: body.issues?.length ?? 0,
        slowestSpans: [],
        recentIssues: [],
      },
    }
  } catch {
    return null
  }
}

function resolveSafeSpecFileName(testInfo: TestInfo): string {
  return testInfo.file.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^.*[\\/]/, '')
}

function resolveDiagnosticsFilePath(testInfo: TestInfo): string | null {
  // utils → playwright → src → apps/web; resolveRepoRootFromCwd maps apps/web → monorepo root
  const runDir = resolvePlaywrightRunDiaryRunDir(
    process.env,
    resolveRepoRootFromCwd(path.resolve(__dirname, '..', '..', '..')),
  )
  if (!runDir) {
    return null
  }
  const fileName = `e2e-failure-diagnostics-${resolveSafeSpecFileName(testInfo)}-${testInfo.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.json`
  return path.join(runDir, 'traces', fileName)
}

function mergeFrontendTraceIntoFailureDiagnostics(
  snapshot: E2eTraceSnapshot | null,
  swapForensics: SwapE2eFormForensics | null,
  liquidityForensics: LiquidityE2eFormForensics | null,
  testInfo: TestInfo,
  enrichedIssues?: E2eTraceSnapshot['issues'],
): void {
  const diagnosticsPath = resolveDiagnosticsFilePath(testInfo)
  if (!diagnosticsPath || (!snapshot && !swapForensics && !liquidityForensics) || !fs.existsSync(diagnosticsPath)) {
    return
  }
  try {
    const existing: E2eFailureDiagnosticsEnriched = JSON.parse(fs.readFileSync(diagnosticsPath, 'utf8'))
    const issues = enrichedIssues ?? snapshot?.issues ?? []
    const onchainIssue = [...issues].reverse().find((issue) => issue.code === 'SWAP_ONCHAIN_FAILED')
    const failedSwapTxHash =
      typeof onchainIssue?.context?.hash === 'string' ? onchainIssue.context.hash : undefined
    const lastLiquidityIssue = [...issues]
      .reverse()
      .find((issue) => String(issue.code ?? '').startsWith('LIQUIDITY_'))
    const merged: E2eFailureDiagnosticsEnriched = {
      ...existing,
      ...(swapForensics ? { swapFormForensics: swapForensics } : {}),
      ...(liquidityForensics ? { liquidityFormForensics: liquidityForensics } : {}),
      frontendTrace: {
        issueCount: issues.length,
        recentIssues: snapshot?.summary.recentIssues ?? [],
        issues,
        ...(failedSwapTxHash !== undefined ? { failedSwapTxHash } : {}),
        ...(lastLiquidityIssue?.code ? { lastLiquidityIssueCode: lastLiquidityIssue.code } : {}),
      },
    }
    fs.writeFileSync(diagnosticsPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
  } catch {
    // Best-effort enrichment only.
  }
}

async function enrichOnChainTraceIssues(
  issues: E2eTraceSnapshot['issues'],
): Promise<E2eTraceSnapshot['issues']> {
  const enriched = [...issues]
  for (let index = enriched.length - 1; index >= 0; index -= 1) {
    const issue = enriched[index]
    if (issue.code !== 'SWAP_ONCHAIN_FAILED') {
      continue
    }
    const hash = typeof issue.context?.hash === 'string' ? (issue.context.hash as Hash) : undefined
    if (!hash || typeof issue.context?.revertSelector === 'string') {
      continue
    }
    const inspection = await inspectAnvilSwapTxReceipt(resolveAnvilMainnetRpcHttpUrl(), hash).catch(
      () => null,
    )
    if (!inspection || inspection.status !== 'reverted') {
      continue
    }
    const revertContext: E2eJsonObject = mergeE2eJsonObjects(issue.context, {
      ...(inspection.revertSelector !== undefined ? { revertSelector: inspection.revertSelector } : {}),
      ...(inspection.revertLabel !== undefined ? { revertLabel: inspection.revertLabel } : {}),
    })
    enriched[index] = {
      ...issue,
      context: revertContext,
    }
    break
  }
  return enriched
}

/** Writes snapshot JSON under `.tmp/playwright/.../traces/` when a run diary is available. */
export function writeE2eTraceSnapshotToRunDiary(
  snapshot: E2eTraceSnapshot | null,
  testInfo: TestInfo,
): string | null {
  const runDir = resolvePlaywrightRunDiaryRunDir()
  if (!runDir || !snapshot) {
    return null
  }
  const tracesDir = path.join(runDir, 'traces')
  fs.mkdirSync(tracesDir, { recursive: true })
  const fileName = `${resolveSafeSpecFileName(testInfo)}-${testInfo.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.json`
  const filePath = path.join(tracesDir, fileName)
  fs.writeFileSync(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  return filePath
}

export async function captureE2eIssueTraceOnFailure(
  page: Page,
  request: APIRequestContext,
  testInfo: TestInfo,
  baseURL: string,
): Promise<string | null> {
  if (testInfo.status === testInfo.expectedStatus) {
    return null
  }
  const fromPage = await readE2eTraceSnapshotFromPage(page)
  const fromProxy = fromPage ? null : await fetchE2eTraceSnapshotFromDevProxy(request, baseURL)
  const snapshot = fromPage ?? fromProxy
  const enrichedIssues = snapshot ? await enrichOnChainTraceIssues(snapshot.issues) : undefined
  const swapForensics = await readSwapFormForensicsFromPage(page).catch(() => null)
  const liquidityForensics = await readLiquidityFormForensicsFromPage(page).catch(() => null)
  const tracePath = writeE2eTraceSnapshotToRunDiary(
    snapshot ?
      {
        ...snapshot,
        issues: enrichedIssues ?? snapshot.issues,
      }
    : null,
    testInfo,
  )
  await captureE2eFailureDiagnostics(request, testInfo)
  mergeFrontendTraceIntoFailureDiagnostics(
    snapshot,
    swapForensics,
    liquidityForensics,
    testInfo,
    enrichedIssues,
  )
  return tracePath
}
