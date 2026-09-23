/**
 * Shared Playwright E2E diary emit for full backend + lightweight stubs.
 * Always gates via isPlaywrightE2eRuntime + resolvePlaywrightRunDiaryTracesDir (via recordE2eBackendTrace).
 */

import type { BackendE2eProcessRole } from 'utilities/src/e2e/backendProcessRole.js'
import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
  readHeaderValue,
} from 'utilities/src/e2e/correlation.js'
import { recordE2eBackendTrace } from 'utilities/src/e2e/recordBackendIssue.js'
import { isPlaywrightE2eRuntime } from 'utilities/src/e2e/runDiaryPath.js'
import type { E2eIssueSeverity, E2eJsonObject } from 'utilities/src/e2e/types.js'

export type { BackendE2eProcessRole }

export type BackendE2eProcessIdentity = {
  role: BackendE2eProcessRole
  listenPort: number
}

let processIdentity: BackendE2eProcessIdentity | null = null

export function setBackendE2eProcessIdentity(identity: BackendE2eProcessIdentity): void {
  processIdentity = { role: identity.role, listenPort: identity.listenPort }
}

export function getBackendE2eProcessIdentity(): BackendE2eProcessIdentity | null {
  return processIdentity
}

export function resolveBackendE2eRequestId(
  headers: Record<string, string | string[] | undefined> | undefined,
  fallback: string,
): string {
  return (
    readHeaderValue(headers, E2E_REQUEST_ID_HEADER) ??
    readHeaderValue(headers, 'x-request-id') ??
    fallback
  )
}

export function resolveBackendE2eCorrelationId(
  headers: Record<string, string | string[] | undefined> | undefined,
): string | undefined {
  return (
    readHeaderValue(headers, E2E_CORRELATION_ID_HEADER) ??
    readHeaderValue(headers, 'x-correlation-id')
  )
}

function pathnameFromUrl(url: string): string {
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return new URL(url).pathname
    }
  } catch {
    // fall through
  }
  const q = url.indexOf('?')
  return q >= 0 ? url.slice(0, q) : url
}

export type EmitBackendHttpE2eTraceInput = {
  role?: BackendE2eProcessRole
  port?: number
  method: string
  url: string
  status: number
  durationMs: number
  code: string
  message?: string
  requestId: string
  correlationId?: string
  severity?: E2eIssueSeverity
  spanName?: string
  spanOp?: string
  context?: E2eJsonObject
  spanData?: E2eJsonObject
}

/**
 * Best-effort diary write. Never throws into the request path.
 * No-ops when not Playwright E2E or when PLAYWRIGHT_RUN_DIR cannot be resolved.
 */
export function emitBackendHttpE2eTrace(input: EmitBackendHttpE2eTraceInput): string | null {
  if (!isPlaywrightE2eRuntime()) {
    return null
  }
  try {
    const identity = processIdentity
    const processRole = input.role ?? identity?.role
    const listenPort = input.port ?? identity?.listenPort
    const pathname = pathnameFromUrl(input.url)
    const severity: E2eIssueSeverity =
      input.severity ?? (input.status >= 500 || input.status === 0 ? 'error' : 'warn')
    return recordE2eBackendTrace({
      severity,
      code: input.code,
      message: input.message ?? `${input.method} ${pathname} → ${input.status}`,
      requestId: input.requestId,
      ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      method: input.method,
      url: input.url,
      pathname,
      statusCode: input.status,
      ...(processRole ? { processRole } : {}),
      ...(listenPort != null ? { listenPort } : {}),
      span: {
        name: input.spanName ?? pathname,
        op: input.spanOp ?? 'http.backend',
        durationMs: input.durationMs,
        ...(input.spanData || input.context
          ? { data: { ...(input.context ?? {}), ...(input.spanData ?? {}) } }
          : {}),
      },
      context: {
        ...(input.context ?? {}),
        durationMs: input.durationMs,
        ...(processRole ? { processRole } : {}),
        ...(listenPort != null ? { listenPort } : {}),
        pathname,
      },
    })
  } catch {
    return null
  }
}
