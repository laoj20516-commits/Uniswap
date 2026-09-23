import { recordLiquidityE2eDiagnostic } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

export type GraphqlE2eTraceSpanInput = {
  name: string
  op: string
  durationMs: number
  data?: E2eJsonObject
}

export type GraphqlE2eTraceIssueInput = {
  severity: 'warn' | 'error'
  code: string
  message: string
  context?: E2eJsonObject
}

function isGraphqlE2eTraceEnabled(): boolean {
  return isPlaywrightEnv() && typeof window !== 'undefined'
}

/**
 * Playwright-only GraphQL forensics bridge.
 * Same contract as {@link recordRestE2eTraceSpan}: liquidity diagnostics ring + E2E issue/span bus.
 */
export function recordGraphqlE2eTraceSpan(input: GraphqlE2eTraceSpanInput): void {
  if (!isGraphqlE2eTraceEnabled()) {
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

export function recordGraphqlE2eTraceIssue(input: GraphqlE2eTraceIssueInput): void {
  if (!isGraphqlE2eTraceEnabled()) {
    return
  }
  recordLiquidityE2eDiagnostic(
    `trace.issue.${input.code}`,
    input.context ?? { message: input.message },
  )
  window.__playwrightRecordE2eIssue__?.(input)
}

export function recordGraphqlE2eDiagnostic(source: string, detail?: E2eJsonObject): void {
  recordLiquidityE2eDiagnostic(source, detail)
}
