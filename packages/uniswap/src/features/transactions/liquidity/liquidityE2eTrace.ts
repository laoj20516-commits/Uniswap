import { recordLiquidityE2eDiagnostic } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

export type LiquidityE2eTraceSpanInput = {
  name: string
  op: string
  durationMs: number
  data?: E2eJsonObject
}

export type LiquidityE2eTraceIssueInput = {
  severity: 'warn' | 'error'
  code: string
  message: string
  context?: E2eJsonObject
}

function isLiquidityE2eTraceEnabled(): boolean {
  return isPlaywrightEnv() && typeof window !== 'undefined'
}

/** Mirrors swap E2E span bridge — packages must not import `apps/web` tracing. */
export function recordLiquidityE2eTraceSpan(input: LiquidityE2eTraceSpanInput): void {
  if (!isLiquidityE2eTraceEnabled()) {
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

export function recordLiquidityE2eTraceIssue(input: LiquidityE2eTraceIssueInput): void {
  if (!isLiquidityE2eTraceEnabled()) {
    return
  }
  recordLiquidityE2eDiagnostic(
    `trace.issue.${input.code}`,
    input.context ?? { message: input.message },
  )
  window.__playwrightRecordE2eIssue__?.(input)
}

declare global {
  interface Window {
    __playwrightRecordE2eSpan__?: (input: LiquidityE2eTraceSpanInput) => void
    __playwrightRecordE2eIssue__?: (input: LiquidityE2eTraceIssueInput) => void
  }
}
