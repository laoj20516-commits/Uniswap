import type { E2eJsonObject } from 'utilities/src/e2e/types'

/** Stable E2E issue codes for GraphQL ops (frontend ring + backend diary + Slack). */
export const GraphqlE2eIssueCode = {
  OpStarted: 'GQL_OP_STARTED',
  OpCompleted: 'GQL_OP_COMPLETED',
  OpEmpty: 'GQL_OP_EMPTY',
  OpFailed: 'GQL_OP_FAILED',
  SearchTokensStarted: 'GQL_SEARCH_TOKENS_STARTED',
  SearchTokensCompleted: 'GQL_SEARCH_TOKENS_COMPLETED',
  SearchTokensEmpty: 'GQL_SEARCH_TOKENS_EMPTY',
  SearchTokensFailed: 'GQL_SEARCH_TOKENS_FAILED',
  TokenProjectsStarted: 'GQL_TOKEN_PROJECTS_STARTED',
  TokenProjectsCompleted: 'GQL_TOKEN_PROJECTS_COMPLETED',
  TokenProjectsEmpty: 'GQL_TOKEN_PROJECTS_EMPTY',
  TokenProjectsFailed: 'GQL_TOKEN_PROJECTS_FAILED',
} as const

export type GraphqlE2eIssueCode = (typeof GraphqlE2eIssueCode)[keyof typeof GraphqlE2eIssueCode]

export const GRAPHQL_E2E_ISSUE_CODES: ReadonlySet<string> = new Set(
  Object.values(GraphqlE2eIssueCode),
)

/** Operations that participate in the Playwright GraphQL closed loop (not every query). */
export const GRAPHQL_E2E_TRACE_OPERATIONS = new Set([
  'SearchTokens',
  'SearchTokensWeb',
  'TokenProjects',
  'RecentlySearchedAssets',
  'PortfolioBalances',
  'QuickTokenBalancesWeb',
])

export function isGraphqlE2eTraceOperation(operationName: string | null | undefined): boolean {
  return typeof operationName === 'string' && GRAPHQL_E2E_TRACE_OPERATIONS.has(operationName)
}

export function buildGraphqlOpRequestE2eContext(input: {
  graphqlOperation: string
  searchQuery?: string
  branch?: 'live' | 'fixture' | 'stub' | 'missing_fixture'
  requestId?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    graphqlOperation: input.graphqlOperation,
    ...(input.searchQuery !== undefined ? { searchQuery: input.searchQuery } : {}),
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildGraphqlOpResultE2eContext(input: {
  graphqlOperation: string
  resultCount?: number
  searchQuery?: string
  hasErrors?: boolean
  errorMessage?: string
  latencyMs?: number
  statusCode?: number
  branch?: 'live' | 'fixture' | 'stub' | 'missing_fixture'
  requestId?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    ...buildGraphqlOpRequestE2eContext({
      graphqlOperation: input.graphqlOperation,
      searchQuery: input.searchQuery,
      branch: input.branch,
      requestId: input.requestId,
    }),
    ...(input.resultCount !== undefined ? { resultCount: input.resultCount } : {}),
    ...(input.hasErrors !== undefined ? { hasErrors: input.hasErrors } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.statusCode !== undefined ? { statusCode: input.statusCode } : {}),
    ...(input.extra ?? {}),
  }
}

/** Map operation + phase to a stable code (SearchTokens* / TokenProjects* get specific codes). */
export function resolveGraphqlE2eIssueCode(
  graphqlOperation: string,
  phase: 'started' | 'completed' | 'empty' | 'failed',
): GraphqlE2eIssueCode {
  const isSearch = graphqlOperation === 'SearchTokens' || graphqlOperation === 'SearchTokensWeb'
  const isTokenProjects = graphqlOperation === 'TokenProjects'
  if (phase === 'started') {
    if (isSearch) {
      return GraphqlE2eIssueCode.SearchTokensStarted
    }
    if (isTokenProjects) {
      return GraphqlE2eIssueCode.TokenProjectsStarted
    }
    return GraphqlE2eIssueCode.OpStarted
  }
  if (phase === 'failed') {
    if (isSearch) {
      return GraphqlE2eIssueCode.SearchTokensFailed
    }
    if (isTokenProjects) {
      return GraphqlE2eIssueCode.TokenProjectsFailed
    }
    return GraphqlE2eIssueCode.OpFailed
  }
  if (phase === 'empty') {
    if (isSearch) {
      return GraphqlE2eIssueCode.SearchTokensEmpty
    }
    if (isTokenProjects) {
      return GraphqlE2eIssueCode.TokenProjectsEmpty
    }
    return GraphqlE2eIssueCode.OpEmpty
  }
  if (isSearch) {
    return GraphqlE2eIssueCode.SearchTokensCompleted
  }
  if (isTokenProjects) {
    return GraphqlE2eIssueCode.TokenProjectsCompleted
  }
  return GraphqlE2eIssueCode.OpCompleted
}

export function graphqlDiagnosticSource(
  graphqlOperation: string,
  phase: 'started' | 'completed' | 'empty' | 'failed',
): string {
  return `graphql.${graphqlOperation}.${phase}`
}

type GraphqlDiagBuckets = {
  started: number
  completed: number
  empty: number
  failed: number
  searchStarted: number
  searchCompleted: number
  searchEmpty: number
  searchFailed: number
  lastOp?: E2eJsonObject
  lastSearch?: E2eJsonObject
  recentSources: string[]
}

type GraphqlDiagCounterKey = Exclude<
  keyof GraphqlDiagBuckets,
  'lastOp' | 'lastSearch' | 'recentSources'
>
type GraphqlDiagLastKey = 'lastOp' | 'lastSearch'

const GRAPHQL_DIAG_RULES: ReadonlyArray<{
  code: string
  diagnosticSources: readonly string[]
  counter: GraphqlDiagCounterKey
  last: GraphqlDiagLastKey
}> = [
  {
    code: GraphqlE2eIssueCode.SearchTokensStarted,
    diagnosticSources: ['graphql.SearchTokens.started', 'graphql.SearchTokensWeb.started'],
    counter: 'searchStarted',
    last: 'lastSearch',
  },
  {
    code: GraphqlE2eIssueCode.SearchTokensCompleted,
    diagnosticSources: ['graphql.SearchTokens.completed', 'graphql.SearchTokensWeb.completed'],
    counter: 'searchCompleted',
    last: 'lastSearch',
  },
  {
    code: GraphqlE2eIssueCode.SearchTokensEmpty,
    diagnosticSources: ['graphql.SearchTokens.empty', 'graphql.SearchTokensWeb.empty'],
    counter: 'searchEmpty',
    last: 'lastSearch',
  },
  {
    code: GraphqlE2eIssueCode.SearchTokensFailed,
    diagnosticSources: ['graphql.SearchTokens.failed', 'graphql.SearchTokensWeb.failed'],
    counter: 'searchFailed',
    last: 'lastSearch',
  },
  {
    code: GraphqlE2eIssueCode.TokenProjectsStarted,
    diagnosticSources: ['graphql.TokenProjects.started'],
    counter: 'started',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.TokenProjectsCompleted,
    diagnosticSources: ['graphql.TokenProjects.completed'],
    counter: 'completed',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.TokenProjectsEmpty,
    diagnosticSources: ['graphql.TokenProjects.empty'],
    counter: 'empty',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.TokenProjectsFailed,
    diagnosticSources: ['graphql.TokenProjects.failed'],
    counter: 'failed',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.OpStarted,
    diagnosticSources: [
      'graphql.RecentlySearchedAssets.started',
      'graphql.PortfolioBalances.started',
      'graphql.QuickTokenBalancesWeb.started',
    ],
    counter: 'started',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.OpCompleted,
    diagnosticSources: [
      'graphql.RecentlySearchedAssets.completed',
      'graphql.PortfolioBalances.completed',
      'graphql.QuickTokenBalancesWeb.completed',
    ],
    counter: 'completed',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.OpEmpty,
    diagnosticSources: [
      'graphql.RecentlySearchedAssets.empty',
      'graphql.PortfolioBalances.empty',
      'graphql.QuickTokenBalancesWeb.empty',
    ],
    counter: 'empty',
    last: 'lastOp',
  },
  {
    code: GraphqlE2eIssueCode.OpFailed,
    diagnosticSources: [
      'graphql.RecentlySearchedAssets.failed',
      'graphql.PortfolioBalances.failed',
      'graphql.QuickTokenBalancesWeb.failed',
    ],
    counter: 'failed',
    last: 'lastOp',
  },
]

function matchesGraphqlDiagSource(
  source: string,
  _code: string,
  diagnosticSources: readonly string[],
): boolean {
  // Forensics ring uses graphql.${operation}.${phase} sources from recordGraphqlE2eDiagnostic.
  // Issue codes live on the E2E issue bus / Slack path (GRAPHQL_E2E_ISSUE_CODES), not here.
  return diagnosticSources.some((entry) => source === entry)
}

function emptyGraphqlDiagBuckets(): GraphqlDiagBuckets {
  return {
    started: 0,
    completed: 0,
    empty: 0,
    failed: 0,
    searchStarted: 0,
    searchCompleted: 0,
    searchEmpty: 0,
    searchFailed: 0,
    recentSources: [],
  }
}

function applyGraphqlDiagnosticEvent(
  buckets: GraphqlDiagBuckets,
  source: string,
  detail: E2eJsonObject,
): void {
  buckets.recentSources.push(source)
  for (const rule of GRAPHQL_DIAG_RULES) {
    if (!matchesGraphqlDiagSource(source, rule.code, rule.diagnosticSources)) {
      continue
    }
    buckets[rule.counter] += 1
    buckets[rule.last] = detail
  }
}

/**
 * Summarize GraphQL diagnostics for Create / Universal Search / failure forensics.
 */
export function summarizeGraphqlDiagnostics(
  diagnostics: ReadonlyArray<{ source: string; detail?: E2eJsonObject }>,
): E2eJsonObject {
  const buckets = emptyGraphqlDiagBuckets()
  for (const event of diagnostics) {
    applyGraphqlDiagnosticEvent(buckets, event.source, event.detail ?? {})
  }

  const lastResultCount =
    typeof buckets.lastSearch?.resultCount === 'number'
      ? buckets.lastSearch.resultCount
      : typeof buckets.lastOp?.resultCount === 'number'
      ? buckets.lastOp.resultCount
      : undefined

  return {
    started: buckets.started,
    completed: buckets.completed,
    empty: buckets.empty,
    failed: buckets.failed,
    searchStarted: buckets.searchStarted,
    searchCompleted: buckets.searchCompleted,
    searchEmpty: buckets.searchEmpty,
    searchFailed: buckets.searchFailed,
    searchEmptyWithoutSuccess: buckets.searchEmpty > 0 && buckets.searchCompleted === 0,
    lastResultCount: lastResultCount ?? null,
    lastOp: buckets.lastOp ?? null,
    lastSearch: buckets.lastSearch ?? null,
    recentSources: buckets.recentSources.slice(-16),
  }
}
