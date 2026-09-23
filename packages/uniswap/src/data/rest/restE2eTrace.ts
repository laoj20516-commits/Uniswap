import { recordLiquidityE2eDiagnostic } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

export type RestE2eTraceSpanInput = {
  name: string
  op: string
  durationMs: number
  data?: E2eJsonObject
}

export type RestE2eTraceIssueInput = {
  severity: 'warn' | 'error'
  code: string
  message: string
  context?: E2eJsonObject
}

function isRestE2eTraceEnabled(): boolean {
  return isPlaywrightEnv() && typeof window !== 'undefined'
}

/**
 * Playwright-only REST forensics bridge.
 * Reuses the liquidity diagnostics ring so Create-page snapshots see ListPools before saga starts.
 */
export function recordRestE2eTraceSpan(input: RestE2eTraceSpanInput): void {
  if (!isRestE2eTraceEnabled()) {
    return
  }
  recordLiquidityE2eDiagnostic(`trace.span.${input.op}`, {
    name: input.name,
    durationMs: input.durationMs,
    ...(input.data ?? {}),
  })
  window.__playwrightRecordE2eSpan__?.({
    name: input.name,
    op: input.op,
    durationMs: input.durationMs,
    data: input.data,
  })
}

export function recordRestE2eTraceIssue(input: RestE2eTraceIssueInput): void {
  if (!isRestE2eTraceEnabled()) {
    return
  }
  recordLiquidityE2eDiagnostic(
    `trace.issue.${input.code}`,
    input.context ?? { message: input.message },
  )
  window.__playwrightRecordE2eIssue__?.(input)
}

export function recordRestE2eDiagnostic(source: string, detail?: E2eJsonObject): void {
  recordLiquidityE2eDiagnostic(source, detail)
}
