import type { Request } from 'express'
import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
  readHeaderValue,
} from 'utilities/src/e2e/correlation.js'
import { isPlaywrightE2eRuntime } from 'utilities/src/e2e/runDiaryPath.js'
import type { E2eIssueSeverity, E2eJsonObject } from 'utilities/src/e2e/types.js'

type ConnectRpcE2eOp = 'rest.list_pools' | 'rest.list_positions' | 'rest.get_position'

function resolveRequestId(req: Request, fallback: string): string {
  const fromHeader =
    readHeaderValue(req.headers as Record<string, string | string[] | undefined>, E2E_REQUEST_ID_HEADER) ??
    readHeaderValue(req.headers as Record<string, string | string[] | undefined>, 'x-request-id')
  return fromHeader || fallback
}

function resolveCorrelationId(req: Request): string | undefined {
  return (
    readHeaderValue(req.headers as Record<string, string | string[] | undefined>, E2E_CORRELATION_ID_HEADER) ??
    readHeaderValue(req.headers as Record<string, string | string[] | undefined>, 'x-correlation-id')
  )
}

/**
 * Playwright-only: write a backend ConnectREST diary snapshot for pools RPCs.
 * Best-effort — never throws into the request path.
 */
export async function recordConnectRpcPoolsE2eTrace(input: {
  req: Request
  url: string
  method: string
  op: ConnectRpcE2eOp
  spanName: string
  severity: E2eIssueSeverity
  code: string
  message: string
  statusCode: number
  durationMs: number
  requestIdFallback: string
  context?: E2eJsonObject
  spanData?: E2eJsonObject
}): Promise<void> {
  if (!isPlaywrightE2eRuntime()) {
    return
  }
  try {
    const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
    const { getBackendE2eProcessIdentity } = await import('../../e2e/backendProcessE2eTrace.js')
    const identity = getBackendE2eProcessIdentity()
    const requestId = resolveRequestId(input.req, input.requestIdFallback)
    const correlationId = resolveCorrelationId(input.req)
    recordE2eBackendTrace({
      severity: input.severity,
      code: input.code,
      message: input.message,
      requestId,
      ...(correlationId ? { correlationId } : {}),
      method: input.method,
      url: input.url,
      statusCode: input.statusCode,
      ...(identity?.role ? { processRole: identity.role } : {}),
      ...(identity?.listenPort != null ? { listenPort: identity.listenPort } : {}),
      span: {
        name: input.spanName,
        op: input.op,
        durationMs: input.durationMs,
        ...(input.spanData ? { data: input.spanData } : {}),
      },
      context: {
        ...(input.context ?? {}),
        durationMs: input.durationMs,
        ...(identity?.role ? { processRole: identity.role } : {}),
        ...(identity?.listenPort != null ? { listenPort: identity.listenPort } : {}),
      },
    })
  } catch {
    // Best-effort E2E diary only.
  }
}

export function summarizeListPositionsJson(jsonResponse: unknown): E2eJsonObject {
  if (!jsonResponse || typeof jsonResponse !== 'object') {
    return { positionCount: 0 }
  }
  const positions = (jsonResponse as { positions?: unknown }).positions
  const list = Array.isArray(positions) ? positions : []
  const first = list[0] as Record<string, unknown> | undefined
  const v4 = first?.v4Position as { poolPosition?: { tokenId?: string } } | undefined
  const v3 = first?.v3Position as { tokenId?: string } | undefined
  const firstTokenId = v4?.poolPosition?.tokenId || v3?.tokenId
  return {
    positionCount: list.length,
    ...(firstTokenId ? { firstTokenId } : {}),
    ...(typeof first?.protocolVersion === 'number' || typeof first?.protocolVersion === 'string'
      ? { firstProtocolVersion: first.protocolVersion }
      : {}),
  }
}

export function summarizeGetPositionJson(jsonResponse: unknown): E2eJsonObject {
  if (!jsonResponse || typeof jsonResponse !== 'object') {
    return { hasPosition: false }
  }
  const position = (jsonResponse as { position?: Record<string, unknown> }).position
  if (!position || typeof position !== 'object') {
    return { hasPosition: false }
  }
  const v4 = position.v4Position as
    | { poolPosition?: { tokenId?: string; feeTier?: string; tickSpacing?: string; liquidity?: string } }
    | undefined
  const v3 = position.v3Position as
    | { tokenId?: string; feeTier?: string; tickSpacing?: string; liquidity?: string }
    | undefined
  const pool = v4?.poolPosition ?? v3
  const hasPosition = Boolean(pool || v4 || v3 || position.v2Pair)
  if (!hasPosition) {
    return { hasPosition: false }
  }
  const tokenId = typeof pool?.tokenId === 'string' ? pool.tokenId : undefined
  return {
    hasPosition: true,
    ...(tokenId ? { positionTokenId: tokenId } : {}),
    ...(pool?.feeTier ? { feeTier: pool.feeTier } : {}),
    ...(pool?.tickSpacing ? { tickSpacing: String(pool.tickSpacing) } : {}),
    ...(pool?.liquidity ? { liquidity: pool.liquidity } : {}),
    ...(typeof position.protocolVersion === 'number' || typeof position.protocolVersion === 'string'
      ? { protocolVersion: position.protocolVersion }
      : {}),
  }
}
