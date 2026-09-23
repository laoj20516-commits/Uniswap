import type { Request } from 'express'
import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
  readHeaderValue,
} from 'utilities/src/e2e/correlation.js'
import {
  buildGraphqlOpResultE2eContext,
  isGraphqlE2eTraceOperation,
  resolveGraphqlE2eIssueCode,
} from 'utilities/src/e2e/graphqlForensics.js'
import { isPlaywrightE2eRuntime } from 'utilities/src/e2e/runDiaryPath.js'
import type { E2eIssueSeverity, E2eJsonObject } from 'utilities/src/e2e/types.js'

function resolveRequestIdFromReq(req: Request, fallback: string): string {
  return (
    readHeaderValue(
      req.headers as Record<string, string | string[] | undefined>,
      E2E_REQUEST_ID_HEADER,
    ) ??
    readHeaderValue(req.headers as Record<string, string | string[] | undefined>, 'x-request-id') ??
    fallback
  )
}

function resolveCorrelationIdFromReq(req: Request): string | undefined {
  return (
    readHeaderValue(
      req.headers as Record<string, string | string[] | undefined>,
      E2E_CORRELATION_ID_HEADER,
    ) ??
    readHeaderValue(
      req.headers as Record<string, string | string[] | undefined>,
      'x-correlation-id',
    )
  )
}

export function countGraphqlResponseResultItems(
  operationName: string,
  bodyString: string | undefined,
): number | undefined {
  if (!bodyString) {
    return undefined
  }
  try {
    const parsed = JSON.parse(bodyString) as { data?: Record<string, unknown>; errors?: unknown[] }
    const data = parsed.data
    if (!data) {
      return undefined
    }
    if (operationName === 'SearchTokens' || operationName === 'SearchTokensWeb') {
      const tokens = data.searchTokens
      return Array.isArray(tokens) ? tokens.length : undefined
    }
    if (operationName === 'TokenProjects') {
      const projects = data.tokenProjects
      return Array.isArray(projects) ? projects.length : undefined
    }
    if (operationName === 'RecentlySearchedAssets') {
      const assets = data.recentlySearchedAssets ?? data.recentSearches
      return Array.isArray(assets) ? assets.length : undefined
    }
    if (operationName === 'PortfolioBalances') {
      const portfolios = data.portfolios
      if (Array.isArray(portfolios)) {
        let tokenCount = 0
        for (const p of portfolios) {
          const tokens = (p as { tokens?: unknown })?.tokens
          if (Array.isArray(tokens)) {
            tokenCount += tokens.length
          }
        }
        return tokenCount
      }
      const balances = data.portfolioBalances ?? data.tokenBalances
      return Array.isArray(balances) ? balances.length : undefined
    }
    if (operationName === 'QuickTokenBalancesWeb') {
      // Production query returns `portfolios[].tokenBalances` (not a top-level quickTokenBalances array).
      const portfolios = data.portfolios
      if (Array.isArray(portfolios)) {
        let balanceCount = 0
        for (const portfolio of portfolios) {
          const balances = (portfolio as { tokenBalances?: unknown })?.tokenBalances
          if (Array.isArray(balances)) {
            balanceCount += balances.length
          }
        }
        return balanceCount
      }
      const balances = data.quickTokenBalances ?? data.tokenBalances
      return Array.isArray(balances) ? balances.length : undefined
    }
    return undefined
  } catch {
    return undefined
  }
}

function phaseForGraphqlHttpResult(input: {
  statusCode: number
  resultCount: number | undefined
  operationName: string
}): 'completed' | 'empty' | 'failed' {
  if (input.statusCode >= 400) {
    return 'failed'
  }
  if (
    input.resultCount === 0 &&
    (input.operationName === 'SearchTokens' ||
      input.operationName === 'SearchTokensWeb' ||
      input.operationName === 'TokenProjects' ||
      input.operationName === 'RecentlySearchedAssets' ||
      input.operationName === 'PortfolioBalances' ||
      input.operationName === 'QuickTokenBalancesWeb')
  ) {
    return 'empty'
  }
  return 'completed'
}

/**
 * Playwright-only: write GraphQL HTTP diary snapshot for allowlisted operations.
 * Best-effort — never throws into the request path.
 */
export async function recordGraphqlHttpE2eTrace(input: {
  req: Request
  operationName: string
  statusCode: number
  durationMs: number
  requestIdFallback: string
  searchQuery?: string
  bodyString?: string
  withinSearchSla?: boolean
}): Promise<void> {
  if (!isPlaywrightE2eRuntime() || !isGraphqlE2eTraceOperation(input.operationName)) {
    return
  }
  try {
    const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
    const { getBackendE2eProcessIdentity } = await import('../e2e/backendProcessE2eTrace.js')
    const identity = getBackendE2eProcessIdentity()
    const requestId = resolveRequestIdFromReq(input.req, input.requestIdFallback)
    const correlationId = resolveCorrelationIdFromReq(input.req) ?? requestId
    const resultCount = countGraphqlResponseResultItems(input.operationName, input.bodyString)
    const phase = phaseForGraphqlHttpResult({
      statusCode: input.statusCode,
      resultCount,
      operationName: input.operationName,
    })
    const code = resolveGraphqlE2eIssueCode(input.operationName, phase)
    const severity: E2eIssueSeverity =
      phase === 'failed' ||
      (input.operationName === 'SearchTokensWeb' && input.withinSearchSla === false)
        ? 'error'
        : 'warn'
    const slaCode =
      input.operationName === 'SearchTokensWeb' && input.withinSearchSla === false
        ? 'SEARCH_TOKENS_WEB_SLA_EXCEEDED'
        : code
    const context = buildGraphqlOpResultE2eContext({
      graphqlOperation: input.operationName,
      searchQuery: input.searchQuery,
      requestId,
      resultCount,
      latencyMs: input.durationMs,
      statusCode: input.statusCode,
      hasErrors: phase === 'failed',
      extra: {
        ...(input.withinSearchSla !== undefined ? { withinSearchSla: input.withinSearchSla } : {}),
        ...(identity?.role ? { processRole: identity.role } : {}),
        ...(identity?.listenPort != null ? { listenPort: identity.listenPort } : {}),
      },
    })

    recordE2eBackendTrace({
      severity,
      code: slaCode,
      message:
        phase === 'failed'
          ? `${input.operationName} status=${input.statusCode}`
          : phase === 'empty'
          ? `${input.operationName} returned empty results`
          : `${input.operationName} completed`,
      requestId,
      correlationId,
      method: 'POST',
      url: input.req.originalUrl || input.req.url || '/v1/graphql',
      statusCode: input.statusCode,
      ...(identity?.role ? { processRole: identity.role } : {}),
      ...(identity?.listenPort != null ? { listenPort: identity.listenPort } : {}),
      span: {
        name: input.operationName,
        op: 'http.graphql.query',
        durationMs: input.durationMs,
        data: context,
      },
      context,
    })
  } catch {
    // Best-effort E2E diary only.
  }
}

export function buildGraphqlHttpE2eContextExtras(input: {
  searchQuery?: string
  tokenCount?: number
  withinSearchSla?: boolean
}): E2eJsonObject {
  return {
    ...(input.searchQuery !== undefined ? { searchQuery: input.searchQuery } : {}),
    ...(input.tokenCount !== undefined ? { tokenCount: input.tokenCount } : {}),
    ...(input.withinSearchSla !== undefined ? { withinSearchSla: input.withinSearchSla } : {}),
  }
}
