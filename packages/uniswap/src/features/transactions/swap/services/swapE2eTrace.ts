import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

export type SwapE2eTraceSpanInput = {
  name: string
  op: string
  durationMs: number
  data?: E2eJsonObject
}

export type SwapE2eTraceIssueInput = {
  severity: 'warn' | 'error'
  code: string
  message: string
  context?: E2eJsonObject
}

function isSwapE2eTraceEnabled(): boolean {
  return isPlaywrightEnv() && typeof window !== 'undefined'
}

/** Mirrors `tracing/trace.ts` → `recordE2eTraceSpan` for packages consumed outside `apps/web`. */
export function recordSwapE2eTraceSpan(input: SwapE2eTraceSpanInput): void {
  if (!isSwapE2eTraceEnabled()) {
    return
  }
  recordSwapE2eDiagnostic(`trace.span.${input.op}`, {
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

export function recordSwapE2eTraceIssue(input: SwapE2eTraceIssueInput): void {
  if (!isSwapE2eTraceEnabled()) {
    return
  }
  recordSwapE2eDiagnostic(`trace.issue.${input.code}`, input.context ?? { message: input.message })
  window.__playwrightRecordE2eIssue__?.(input)
}

/**
 * Production-parity span wrapper (same contract as `trace()` in `apps/web/src/tracing/trace.ts`):
 * measure async work, record span on completion, record issue + rethrow on failure.
 */
export async function withSwapE2eTraceSpan<T>(
  context: { name: string; op: string; data?: E2eJsonObject },
  fn: () => Promise<T>,
  options?: {
    enrichSpanData?: (result: T) => E2eJsonObject
    issueOnError?: {
      code: string
      severity?: 'warn' | 'error'
      mapMessage?: (error: unknown) => string
      mapContext?: (error: unknown) => E2eJsonObject
    }
  },
): Promise<T> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
  try {
    const result = await fn()
    const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
    recordSwapE2eTraceSpan({
      name: context.name,
      op: context.op,
      durationMs,
      data: {
        ok: true,
        ...(context.data ?? {}),
        ...(options?.enrichSpanData?.(result) ?? {}),
      },
    })
    return result
  } catch (error) {
    const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
    const message =
      options?.issueOnError?.mapMessage?.(error) ??
      (error instanceof Error ? error.message : String(error))
    recordSwapE2eTraceSpan({
      name: context.name,
      op: context.op,
      durationMs,
      data: {
        ok: false,
        error: message,
        ...(context.data ?? {}),
        ...(options?.issueOnError?.mapContext?.(error) ?? {}),
      },
    })
    if (options?.issueOnError) {
      recordSwapE2eTraceIssue({
        severity: options.issueOnError.severity ?? 'error',
        code: options.issueOnError.code,
        message,
        context: {
          op: context.op,
          durationMs,
          ...(context.data ?? {}),
          ...(options.issueOnError.mapContext?.(error) ?? {}),
        },
      })
    }
    throw error
  }
}

declare global {
  interface Window {
    __playwrightRecordE2eSpan__?: (input: SwapE2eTraceSpanInput) => void
    __playwrightRecordE2eIssue__?: (input: SwapE2eTraceIssueInput) => void
  }
}
