import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
  readHeaderValue,
} from 'utilities/src/e2e/correlation.js'
import {
  E2E_PROXY_BACKEND_ORIGIN_HEADER,
  E2E_PROXY_DURATION_MS_HEADER,
  E2E_PROXY_ROUTE_HEADER,
  PagesFunctionsE2eIssueCode,
  buildPagesProxyE2eContext,
  isPagesFunctionsE2eRuntime,
  pagesFunctionsDiagnosticSource,
  resolvePagesProxyIssueCode,
} from 'utilities/src/e2e/pagesFunctionsForensics.js'
import type { E2eIssueSeverity, E2eJsonObject } from 'utilities/src/e2e/types.js'

/**
 * Node diary writer (`recordBackendIssue.recordE2eBackendTrace`).
 * Cloudflare Pages Function modules never import the Node `fs` implementation —
 * Node runtimes register a writer at bootstrap (Jest / Playwright static server).
 */
export type E2eBackendDiaryWriter = (input: {
  severity: E2eIssueSeverity
  code: string
  message: string
  requestId: string
  correlationId?: string
  method?: string
  url?: string
  statusCode?: number
  context?: E2eJsonObject
  span?: {
    name: string
    op: string
    durationMs: number
    data?: E2eJsonObject
  }
}) => string | null

let registeredDiaryWriter: E2eBackendDiaryWriter | null = null

export function registerE2eBackendDiaryWriter(writer: E2eBackendDiaryWriter): void {
  registeredDiaryWriter = writer
}

export function getE2eBackendDiaryWriter(): E2eBackendDiaryWriter | null {
  return registeredDiaryWriter
}

export type RecordPagesProxyE2eTraceInput = {
  pathname: string
  method: string
  statusCode: number
  latencyMs: number
  backendOrigin: string
  requestId: string
  correlationId?: string
  ok: boolean
  errorMessage?: string
  url?: string
}

function makeRequestId(): string {
  return `pages_proxy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Ensure inbound proxy hop has x-request-id for frontend↔backend correlation.
 * Returns the request id that will be used for diary + response headers.
 */
export function ensurePagesProxyRequestId(headers: Headers): string {
  const existing = headers.get(E2E_REQUEST_ID_HEADER) ?? headers.get('x-request-id') ?? undefined
  if (existing && existing.trim() !== '') {
    return existing.trim()
  }
  const requestId = makeRequestId()
  headers.set(E2E_REQUEST_ID_HEADER, requestId)
  return requestId
}

export function applyPagesProxyE2eResponseHeaders(
  headers: Headers,
  input: {
    requestId: string
    pathname: string
    latencyMs: number
    backendOrigin: string
  },
): void {
  headers.set(E2E_REQUEST_ID_HEADER, input.requestId)
  headers.set(E2E_PROXY_DURATION_MS_HEADER, String(input.latencyMs))
  headers.set(E2E_PROXY_ROUTE_HEADER, input.pathname)
  headers.set(E2E_PROXY_BACKEND_ORIGIN_HEADER, input.backendOrigin)
}

/**
 * Node / Playwright diary for Pages middleware proxy hops.
 * Workers: call only when a Node diary writer is registered; never throws into the request path.
 */
export async function recordPagesProxyE2eTrace(
  input: RecordPagesProxyE2eTraceInput,
): Promise<void> {
  if (!isPagesFunctionsE2eRuntime()) {
    return
  }
  try {
    const recordE2eBackendTrace = getE2eBackendDiaryWriter()
    if (!recordE2eBackendTrace) {
      return
    }
    const code = resolvePagesProxyIssueCode({
      ok: input.ok,
      latencyMs: input.latencyMs,
      statusCode: input.statusCode,
    })
    const severity: E2eIssueSeverity =
      code === PagesFunctionsE2eIssueCode.ProxyFailed ? 'error' : 'warn'
    const context = buildPagesProxyE2eContext({
      pathname: input.pathname,
      method: input.method,
      statusCode: input.statusCode,
      latencyMs: input.latencyMs,
      backendOrigin: input.backendOrigin,
      requestId: input.requestId,
      errorMessage: input.errorMessage,
    })
    const phase =
      code === PagesFunctionsE2eIssueCode.ProxyFailed
        ? 'failed'
        : code === PagesFunctionsE2eIssueCode.ProxySlow
        ? 'slow'
        : 'completed'
    recordE2eBackendTrace({
      severity,
      code,
      message:
        code === PagesFunctionsE2eIssueCode.ProxyFailed
          ? `Pages proxy failed ${input.method} ${input.pathname}`
          : code === PagesFunctionsE2eIssueCode.ProxySlow
          ? `Pages proxy slow ${input.latencyMs}ms ${input.method} ${input.pathname}`
          : `Pages proxy ${input.method} ${input.pathname}`,
      requestId: input.requestId,
      ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      method: input.method,
      url: input.url ?? input.pathname,
      statusCode: input.statusCode,
      span: {
        name: `Pages proxy ${input.pathname}`,
        op: 'pages.proxy',
        durationMs: input.latencyMs,
        data: context,
      },
      context: {
        ...context,
        diagnosticSource: pagesFunctionsDiagnosticSource('proxy', phase),
      },
    })
  } catch {
    // Best-effort diary only (Workers without fs must never throw).
  }
}

export async function recordPagesFunctionsSurfaceE2eTrace(input: {
  severity: E2eIssueSeverity
  code: string
  message: string
  requestId: string
  method?: string
  url: string
  statusCode?: number
  op: string
  spanName: string
  durationMs: number
  context: E2eJsonObject
}): Promise<void> {
  if (!isPagesFunctionsE2eRuntime()) {
    return
  }
  try {
    const recordE2eBackendTrace = getE2eBackendDiaryWriter()
    if (!recordE2eBackendTrace) {
      return
    }
    recordE2eBackendTrace({
      severity: input.severity,
      code: input.code,
      message: input.message,
      requestId: input.requestId,
      method: input.method ?? 'GET',
      url: input.url,
      ...(input.statusCode !== undefined ? { statusCode: input.statusCode } : {}),
      span: {
        name: input.spanName,
        op: input.op,
        durationMs: input.durationMs,
        data: input.context,
      },
      context: input.context,
    })
  } catch {
    // Best-effort only.
  }
}

export function readPagesProxyRequestIdFromHeaders(
  headers: Record<string, string | string[] | undefined> | Headers | undefined,
): string | undefined {
  if (!headers) {
    return undefined
  }
  if (typeof (headers as Headers).get === 'function') {
    const h = headers as Headers
    return h.get(E2E_REQUEST_ID_HEADER) ?? h.get('x-request-id') ?? undefined
  }
  return (
    readHeaderValue(
      headers as Record<string, string | string[] | undefined>,
      E2E_REQUEST_ID_HEADER,
    ) ?? readHeaderValue(headers as Record<string, string | string[] | undefined>, 'x-request-id')
  )
}

export function readPagesProxyCorrelationIdFromHeaders(
  headers: Record<string, string | string[] | undefined> | Headers | undefined,
): string | undefined {
  if (!headers) {
    return undefined
  }
  if (typeof (headers as Headers).get === 'function') {
    const h = headers as Headers
    return h.get(E2E_CORRELATION_ID_HEADER) ?? h.get('x-correlation-id') ?? undefined
  }
  return (
    readHeaderValue(
      headers as Record<string, string | string[] | undefined>,
      E2E_CORRELATION_ID_HEADER,
    ) ??
    readHeaderValue(headers as Record<string, string | string[] | undefined>, 'x-correlation-id')
  )
}
