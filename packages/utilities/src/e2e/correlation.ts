import { mergeE2eJsonObjects } from 'utilities/src/e2e/jsonObject.js'
import type { E2eIssueRecord, E2eJsonObject } from 'utilities/src/e2e/types.js'

export type { E2eProxyCorrelationRecord } from './types.js'

export const E2E_REQUEST_ID_HEADER = 'x-request-id'
export const E2E_CORRELATION_ID_HEADER = 'x-correlation-id'

export function readHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) {
    return undefined
  }
  const raw = headers[name] ?? headers[name.toLowerCase()]
  if (Array.isArray(raw)) {
    return raw[0]?.trim() || undefined
  }
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined
}

/**
 * Attach proxy correlation onto an issue context **without overwriting** fields the issuer
 * already set (e.g. GraphQL Apollo `gql_*` requestId). Blind overwrite caused diary noise where
 * SearchTokensWeb issues inherited the latest `/v1/amplitude-proxy` stamp.
 */
export function mergeE2eIssueCorrelationContext(
  context: E2eJsonObject | undefined,
  correlation?: {
    requestId?: string
    correlationId?: string
    proxyRoute?: string
    proxyStatusCode?: number
  },
): E2eJsonObject | undefined {
  const requestId = correlation?.requestId
  const correlationId = correlation?.correlationId
  if (
    !requestId &&
    !correlationId &&
    correlation?.proxyRoute == null &&
    correlation?.proxyStatusCode == null
  ) {
    return context
  }
  const hasOwnRequestId = typeof context?.requestId === 'string' && context.requestId.trim() !== ''
  const hasOwnCorrelationId =
    typeof context?.correlationId === 'string' && context.correlationId.trim() !== ''
  const hasOwnProxyRoute = typeof context?.proxyRoute === 'string' && context.proxyRoute.trim() !== ''
  const hasOwnProxyStatus = context?.proxyStatusCode != null

  // Issue already carries its own id (GraphQL / app forensics) — do not steal the global last-proxy stamp.
  if (hasOwnRequestId && requestId && context?.requestId !== requestId) {
    return context
  }

  return mergeE2eJsonObjects(context, {
    ...(!hasOwnRequestId && requestId ? { requestId } : {}),
    ...(!hasOwnCorrelationId && correlationId ? { correlationId } : {}),
    ...(!hasOwnProxyRoute && correlation?.proxyRoute ? { proxyRoute: correlation.proxyRoute } : {}),
    ...(!hasOwnProxyStatus && correlation?.proxyStatusCode != null
      ? { proxyStatusCode: correlation.proxyStatusCode }
      : {}),
  })
}

export function enrichE2eIssueRecord(
  issue: E2eIssueRecord,
  correlation?: { requestId?: string; correlationId?: string },
): E2eIssueRecord {
  const requestId =
    issue.requestId ??
    (typeof issue.context?.requestId === 'string' ? issue.context.requestId : undefined) ??
    correlation?.requestId
  const correlationId =
    issue.correlationId ??
    (typeof issue.context?.correlationId === 'string' ? issue.context.correlationId : undefined) ??
    correlation?.correlationId
  const context = mergeE2eIssueCorrelationContext(issue.context, {
    requestId,
    correlationId,
  })
  return {
    ...issue,
    ...(requestId ? { requestId } : {}),
    ...(correlationId ? { correlationId } : {}),
    ...(context ? { context } : {}),
  }
}

export function collectRequestIdsFromSnapshot(snapshot: {
  requestId?: string
  correlationId?: string
  issues?: E2eIssueRecord[]
}): string[] {
  const ids = new Set<string>()
  if (snapshot.requestId) {
    ids.add(snapshot.requestId)
  }
  for (const issue of snapshot.issues ?? []) {
    if (issue.requestId) {
      ids.add(issue.requestId)
    }
    const fromContext = issue.context?.requestId
    if (typeof fromContext === 'string' && fromContext.trim() !== '') {
      ids.add(fromContext)
    }
  }
  return [...ids]
}
