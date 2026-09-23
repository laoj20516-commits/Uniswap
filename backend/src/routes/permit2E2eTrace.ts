/**
 * Permit2 REST Playwright diary emit (`/api/permit2/*`).
 * Gates via emitBackendHttpE2eTrace → isPlaywrightE2eRuntime.
 */

import type { Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { Permit2E2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from '../e2e/backendProcessE2eTrace.js'

export type Permit2E2eHandlerKind = 'bootstrap' | 'health' | 'list' | 'submit' | 'status' | 'reusable'

const PERMIT2_HANDLER_CODES: Record<
  Permit2E2eHandlerKind,
  { completed: Permit2E2eIssueCode; failed: Permit2E2eIssueCode }
> = {
  bootstrap: {
    completed: Permit2E2eIssueCode.BootstrapCompleted,
    failed: Permit2E2eIssueCode.BootstrapFailed,
  },
  health: {
    completed: Permit2E2eIssueCode.HealthCompleted,
    failed: Permit2E2eIssueCode.HealthFailed,
  },
  list: {
    completed: Permit2E2eIssueCode.ListCompleted,
    failed: Permit2E2eIssueCode.ListFailed,
  },
  submit: {
    completed: Permit2E2eIssueCode.SubmitCompleted,
    failed: Permit2E2eIssueCode.SubmitFailed,
  },
  status: {
    completed: Permit2E2eIssueCode.StatusCompleted,
    failed: Permit2E2eIssueCode.StatusFailed,
  },
  reusable: {
    completed: Permit2E2eIssueCode.ReusableCompleted,
    failed: Permit2E2eIssueCode.ReusableFailed,
  },
}

const PERMIT2_SPAN: Record<Permit2E2eHandlerKind, { name: string; op: string }> = {
  bootstrap: { name: 'permit2.bootstrap', op: 'permit2.bootstrap' },
  health: { name: 'permit2.health', op: 'permit2.health' },
  list: { name: 'permit2.list', op: 'permit2.list' },
  submit: { name: 'permit2.submit', op: 'permit2.submit' },
  status: { name: 'permit2.status', op: 'permit2.status' },
  reusable: { name: 'permit2.reusable', op: 'permit2.reusable' },
}

/**
 * Attach once per request: writes `backend-request-*.json` on `res.finish`
 * (covers early returns). No-op outside Playwright E2E.
 */
export function attachPermit2E2eTraceOnFinish(
  req: Request,
  res: Response,
  kind: Permit2E2eHandlerKind,
): void {
  const startedAt = performance.now()
  res.on('finish', () => {
    try {
      const status = res.statusCode
      const success = status >= 200 && status < 400
      const codes = PERMIT2_HANDLER_CODES[kind]
      const span = PERMIT2_SPAN[kind]
      const headers = req.headers as Record<string, string | string[] | undefined>
      const requestId = resolveBackendE2eRequestId(headers, `permit2_${randomUUID().slice(0, 12)}`)
      const correlationId = resolveBackendE2eCorrelationId(headers)
      const url = req.originalUrl || req.url || `/api/permit2/${kind}`
      emitBackendHttpE2eTrace({
        method: req.method,
        url,
        status,
        durationMs: Math.max(0, performance.now() - startedAt),
        code: success ? codes.completed : codes.failed,
        message: success
          ? `permit2.${kind} completed`
          : `permit2.${kind} failed with HTTP ${status}`,
        requestId,
        ...(correlationId ? { correlationId } : {}),
        severity: success ? 'warn' : 'error',
        spanName: span.name,
        spanOp: span.op,
        context: {
          mountPath: '/api/permit2',
          handler: kind,
        },
      })
    } catch {
      // Best-effort E2E diary only.
    }
  })
}
