/**
 * Shared Trading API Playwright diary emit (quote / swap / LP / check_delegation).
 * Gates via emitBackendHttpE2eTrace → isPlaywrightE2eRuntime.
 */

import type { Request } from 'express'
import { TradingApiE2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import type { E2eIssueSeverity, E2eJsonObject } from 'utilities/src/e2e/types.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from '../../e2e/backendProcessE2eTrace.js'

export function emitTradingApiE2eTrace(input: {
  req: Request
  url: string
  status: number
  durationMs: number
  code: TradingApiE2eIssueCode | string
  message: string
  requestId: string
  severity?: E2eIssueSeverity
  spanName: string
  spanOp: string
  context?: E2eJsonObject
}): void {
  const headers = input.req.headers as Record<string, string | string[] | undefined>
  const requestId = resolveBackendE2eRequestId(headers, input.requestId)
  const correlationId = resolveBackendE2eCorrelationId(headers)
  emitBackendHttpE2eTrace({
    method: 'POST',
    url: input.url,
    status: input.status,
    durationMs: input.durationMs,
    code: input.code,
    message: input.message,
    requestId,
    ...(correlationId ? { correlationId } : {}),
    severity: input.severity,
    spanName: input.spanName,
    spanOp: input.spanOp,
    context: input.context,
  })
}

export type TradingApiE2eHandlerKind = 'quote' | 'swap' | 'lp' | 'check_delegation'

const TRADING_API_HANDLER_CODES: Record<
  TradingApiE2eHandlerKind,
  { completed: TradingApiE2eIssueCode; failed: TradingApiE2eIssueCode }
> = {
  quote: {
    completed: TradingApiE2eIssueCode.QuoteCompleted,
    failed: TradingApiE2eIssueCode.QuoteFailed,
  },
  swap: {
    completed: TradingApiE2eIssueCode.SwapCompleted,
    failed: TradingApiE2eIssueCode.SwapFailed,
  },
  lp: {
    completed: TradingApiE2eIssueCode.LpCompleted,
    failed: TradingApiE2eIssueCode.LpFailed,
  },
  check_delegation: {
    completed: TradingApiE2eIssueCode.CheckDelegationCompleted,
    failed: TradingApiE2eIssueCode.CheckDelegationFailed,
  },
}

/** Best-effort success/failure diary emit for Trading API handlers. */
export function emitTradingApiHandlerOutcomeE2e(input: {
  req: Request
  url: string
  status: number
  durationMs: number
  requestId: string
  spanName: string
  spanOp: string
  kind: TradingApiE2eHandlerKind
  success: boolean
  message?: string
  context?: E2eJsonObject
}): void {
  try {
    const codes = TRADING_API_HANDLER_CODES[input.kind]
    emitTradingApiE2eTrace({
      req: input.req,
      url: input.url,
      status: input.status,
      durationMs: input.durationMs,
      code: input.success ? codes.completed : codes.failed,
      message:
        input.message ?? (input.success ? `${input.spanName} completed` : `${input.spanName} failed`),
      requestId: input.requestId,
      severity: input.success ? 'warn' : 'error',
      spanName: input.spanName,
      spanOp: input.spanOp,
      context: input.context,
    })
  } catch {
    // Best-effort E2E diary only.
  }
}
