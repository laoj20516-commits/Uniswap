import { ApolloLink, Observable } from '@apollo/client'
import { isPlaywrightEnv } from 'utilities/src/environment/env'
import { E2E_REQUEST_ID_HEADER } from 'utilities/src/e2e/correlation'
import {
  buildGraphqlOpRequestE2eContext,
  buildGraphqlOpResultE2eContext,
  graphqlDiagnosticSource,
  isGraphqlE2eTraceOperation,
  resolveGraphqlE2eIssueCode,
} from 'utilities/src/e2e/graphqlForensics'
import {
  recordGraphqlE2eDiagnostic,
  recordGraphqlE2eTraceIssue,
  recordGraphqlE2eTraceSpan,
} from 'uniswap/src/data/graphqlE2eTrace'

function isGraphqlE2eApolloLinkEnabled(): boolean {
  return isPlaywrightEnv() && typeof window !== 'undefined'
}

function makeRequestId(): string {
  return `gql_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Diary `branch`: Playwright Universal Search stub routes register `full-stub` on window;
 * live-backend isolation + production stay `live` (real HTTP / local backend).
 * Do not confuse with MockLink — this link only runs on the HTTP Apollo path.
 */
function resolveGraphqlE2eBranch(): 'live' | 'stub' {
  if (typeof window === 'undefined') {
    return 'live'
  }
  return window.__playwrightUniversalSearchGraphqlStub__ === 'full-stub' ? 'stub' : 'live'
}

function readSearchQuery(variables: Record<string, unknown> | undefined): string | undefined {
  if (!variables) {
    return undefined
  }
  if (typeof variables.searchQuery === 'string') {
    return variables.searchQuery
  }
  if (typeof variables.query === 'string') {
    return variables.query
  }
  return undefined
}

function countGraphqlResultItems(operationName: string, data: unknown): number | undefined {
  if (!data || typeof data !== 'object') {
    return undefined
  }
  const root = data as Record<string, unknown>
  if (operationName === 'SearchTokens' || operationName === 'SearchTokensWeb') {
    const tokens = root.searchTokens
    return Array.isArray(tokens) ? tokens.length : undefined
  }
  if (operationName === 'TokenProjects') {
    const projects = root.tokenProjects
    return Array.isArray(projects) ? projects.length : undefined
  }
  if (operationName === 'RecentlySearchedAssets') {
    const assets = root.recentlySearchedAssets ?? root.recentSearches
    return Array.isArray(assets) ? assets.length : undefined
  }
  if (operationName === 'PortfolioBalances' || operationName === 'QuickTokenBalancesWeb') {
    const portfolios = root.portfolios
    if (Array.isArray(portfolios)) {
      return portfolios.length
    }
  }
  return undefined
}

function isEmptyResult(operationName: string, resultCount: number | undefined): boolean {
  if (resultCount === undefined) {
    return false
  }
  if (
    operationName === 'SearchTokens' ||
    operationName === 'SearchTokensWeb' ||
    operationName === 'TokenProjects' ||
    operationName === 'RecentlySearchedAssets'
  ) {
    return resultCount === 0
  }
  return false
}

/**
 * Playwright-only Apollo link: inject x-request-id and emit allowlisted GraphQL ops
 * via {@link recordGraphqlE2eDiagnostic} / issue / span (same path as REST E2E).
 */
export function createGraphqlE2eApolloLink(): ApolloLink {
  return new ApolloLink((operation, forward) => {
    if (!isGraphqlE2eApolloLinkEnabled()) {
      return forward(operation)
    }

    const operationName = operation.operationName
    if (!isGraphqlE2eTraceOperation(operationName)) {
      return forward(operation)
    }

    const requestId = makeRequestId()
    const variables = operation.variables as Record<string, unknown> | undefined
    const searchQuery = readSearchQuery(variables)
    const startedAt = Date.now()
    const branch = resolveGraphqlE2eBranch()
    const baseContext = buildGraphqlOpRequestE2eContext({
      graphqlOperation: operationName,
      searchQuery,
      branch,
      requestId,
    })

    operation.setContext(({ headers = {} }: { headers?: Record<string, string> }) => ({
      headers: {
        ...headers,
        [E2E_REQUEST_ID_HEADER]: requestId,
      },
    }))

    recordGraphqlE2eDiagnostic(graphqlDiagnosticSource(operationName, 'started'), baseContext)
    recordGraphqlE2eTraceIssue({
      severity: 'warn',
      code: resolveGraphqlE2eIssueCode(operationName, 'started'),
      message: `${operationName} started`,
      context: baseContext,
    })

    return new Observable((observer) => {
      const subscription = forward(operation).subscribe({
        next: (result) => {
          const latencyMs = Date.now() - startedAt
          const graphqlErrors = result.errors?.map((err) => err.message) ?? []
          const hasErrors = graphqlErrors.length > 0
          const resultCount = countGraphqlResultItems(operationName, result.data)
          const empty = !hasErrors && isEmptyResult(operationName, resultCount)
          const phase = hasErrors ? 'failed' : empty ? 'empty' : 'completed'
          const context = buildGraphqlOpResultE2eContext({
            graphqlOperation: operationName,
            searchQuery,
            branch,
            requestId,
            resultCount,
            hasErrors,
            errorMessage: hasErrors ? graphqlErrors.join('; ') : undefined,
            latencyMs,
          })

          recordGraphqlE2eDiagnostic(graphqlDiagnosticSource(operationName, phase), context)
          recordGraphqlE2eTraceIssue({
            severity: hasErrors ? 'error' : 'warn',
            code: resolveGraphqlE2eIssueCode(operationName, phase),
            message:
              phase === 'failed'
                ? `${operationName} failed`
                : phase === 'empty'
                  ? `${operationName} returned empty results`
                  : `${operationName} completed`,
            context,
          })
          recordGraphqlE2eTraceSpan({
            name: operationName,
            op: 'http.graphql.query',
            durationMs: latencyMs,
            data: context,
          })
          observer.next(result)
        },
        error: (error: unknown) => {
          const latencyMs = Date.now() - startedAt
          const context = buildGraphqlOpResultE2eContext({
            graphqlOperation: operationName,
            searchQuery,
            branch,
            requestId,
            hasErrors: true,
            errorMessage: error instanceof Error ? error.message : String(error),
            latencyMs,
          })
          recordGraphqlE2eDiagnostic(graphqlDiagnosticSource(operationName, 'failed'), context)
          recordGraphqlE2eTraceIssue({
            severity: 'error',
            code: resolveGraphqlE2eIssueCode(operationName, 'failed'),
            message: `${operationName} network/transport failed`,
            context,
          })
          recordGraphqlE2eTraceSpan({
            name: `${operationName} failed`,
            op: 'http.graphql.query',
            durationMs: latencyMs,
            data: context,
          })
          observer.error(error)
        },
        complete: () => observer.complete(),
      })
      return () => subscription.unsubscribe()
    })
  })
}
