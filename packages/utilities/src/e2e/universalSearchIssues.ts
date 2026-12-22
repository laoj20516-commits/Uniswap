import { mergeE2eIssueCorrelationContext } from 'utilities/src/e2e/correlation.js'
import { mergeE2eJsonObjects } from 'utilities/src/e2e/jsonObject.js'
import type { E2eFailureMatchInput, E2eJsonObject } from 'utilities/src/e2e/types.js'

/** Stable E2E issue codes for Universal Search (frontend trace ring + Slack). */
export const E2E_UNIVERSAL_SEARCH_ISSUE_CODES = {
  HISTORY_EMPTY: 'UNIVERSAL_SEARCH_HISTORY_EMPTY',
  RECENT_ASSETS_FAILED: 'UNIVERSAL_SEARCH_RECENT_ASSETS_FAILED',
  TOKENS_WEB_FAILED: 'UNIVERSAL_SEARCH_TOKENS_WEB_FAILED',
  PORTFOLIO_TOKEN_IDENTITY_INVALID: 'PORTFOLIO_TOKEN_IDENTITY_INVALID',
} as const

export type UniversalSearchStubHitSnapshot = {
  searchTokensWeb: boolean
  recentlySearchedAssets: boolean
}

export type UniversalSearchUiDiagnosticContext = {
  searchRevampEnabled?: boolean
  legacySearchOpen?: boolean
  searchValue?: string
  debouncedSearchQuery?: string
  hasInput?: boolean
  tokensLoading?: boolean
  rawSearchTokensCount?: number
  filteredSearchTokensCount?: number
  apolloError?: string | null
  querySkipped?: boolean
}

export type UniversalSearchNetworkDiagnosticContext = {
  responseSearchTokensCount?: number
  responseHasErrors?: boolean
  graphqlErrors?: string[]
  responseParseFailed?: boolean
  responseSearchTokens?: Array<{
    chain?: string
    symbol?: string
    standard?: string
    address?: string | null
  }>
}

export type UniversalSearchDiagnosticContext = UniversalSearchUiDiagnosticContext &
  UniversalSearchNetworkDiagnosticContext & {
    expectedAddress?: string
    persistKey?: string | null
    rehydrated?: boolean | null
    resultCount?: number
    persistedResultCount?: number
    tokenAddresses?: string[]
    persistedTokenAddresses?: string[]
    stubHits?: UniversalSearchStubHitSnapshot
    graphqlOperation?: string
    searchQuery?: string
    status?: number | string
    requestId?: string
    correlationId?: string
    /** Playwright navigation / page shell failures */
    path?: string
    url?: string
    pageUrl?: string
    error?: string
    message?: string
    phase?: string
    /** Backend GraphQL trace (SearchTokensWeb SLA / HTTP errors) */
    durationMs?: number
    withinSearchSla?: boolean
    tokenCount?: number
  }

export function inferGraphqlOperationFromFailure(
  failure: E2eFailureMatchInput,
): string | undefined {
  const haystack = `${failure.failureReason ?? ''} ${failure.test ?? ''} ${failure.suite ?? ''}`
  if (/SearchTokensWeb/i.test(haystack)) {
    return 'SearchTokensWeb'
  }
  if (/SearchTokens/i.test(haystack)) {
    return 'SearchTokens'
  }
  if (/TokenProjects/i.test(haystack)) {
    return 'TokenProjects'
  }
  if (/RecentlySearchedAssets/i.test(haystack)) {
    return 'RecentlySearchedAssets'
  }
  if (/UNIVERSAL_SEARCH|Universal search|Recent searches/i.test(haystack)) {
    return 'SearchTokensWeb'
  }
  if (/GQL_SEARCH_TOKENS/i.test(haystack)) {
    return 'SearchTokens'
  }
  return undefined
}

export function universalSearchDiagnosticToE2eObject(
  base: UniversalSearchDiagnosticContext,
): E2eJsonObject {
  const context: E2eJsonObject = {}
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined) {
      context[key] = value
    }
  }
  return context
}

export function buildUniversalSearchIssueContext(
  base: UniversalSearchDiagnosticContext,
  correlation?: {
    requestId?: string
    correlationId?: string
    proxyRoute?: string
    proxyStatusCode?: number
  },
): E2eJsonObject {
  return mergeE2eJsonObjects(
    universalSearchDiagnosticToE2eObject(base),
    mergeE2eIssueCorrelationContext(undefined, correlation),
  )
}

type UniversalSearchSlackLineFormatter = (context: E2eJsonObject) => string | undefined

function formatRehydratedSlackLine(context: E2eJsonObject): string | undefined {
  if (typeof context.rehydrated === 'boolean') {
    return `  rehydrated: ${context.rehydrated}`
  }
  return undefined
}

function formatStubHitsSlackLine(context: E2eJsonObject): string | undefined {
  if (
    !context.stubHits ||
    typeof context.stubHits !== 'object' ||
    Array.isArray(context.stubHits)
  ) {
    return undefined
  }
  const hits = context.stubHits as UniversalSearchStubHitSnapshot
  return `  stub: SearchTokensWeb=${hits.searchTokensWeb ? 'hit' : 'miss'} RecentlySearchedAssets=${
    hits.recentlySearchedAssets ? 'hit' : 'miss'
  }`
}

function formatSearchHistorySlackLine(context: E2eJsonObject): string | undefined {
  if (typeof context.resultCount !== 'number' && typeof context.persistedResultCount !== 'number') {
    return undefined
  }
  return `  searchHistory: redux=${context.resultCount ?? '?'} persisted=${
    context.persistedResultCount ?? '?'
  } persistKey=${String(context.persistKey ?? 'none')}`
}

function formatGraphqlOperationSlackLine(context: E2eJsonObject): string | undefined {
  if (typeof context.graphqlOperation !== 'string') {
    return undefined
  }
  return `  graphql: \`${context.graphqlOperation}\``
}

function formatNonEmptyStringSlackLine(
  context: E2eJsonObject,
  key: string,
  label: string,
  wrapBackticks = false,
): string | undefined {
  const value = context[key]
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined
  }
  return wrapBackticks ? `  ${label}: \`${value}\`` : `  ${label}: ${value}`
}

function formatBooleanSlackLine(
  context: E2eJsonObject,
  key: string,
  label: string,
): string | undefined {
  if (typeof context[key] !== 'boolean') {
    return undefined
  }
  return `  ${label}: ${context[key]}`
}

function formatTokenCountsSlackLine(context: E2eJsonObject): string | undefined {
  if (
    typeof context.rawSearchTokensCount !== 'number' &&
    typeof context.filteredSearchTokensCount !== 'number'
  ) {
    return undefined
  }
  return `  tokens: raw=${context.rawSearchTokensCount ?? '?'} filtered=${
    context.filteredSearchTokensCount ?? '?'
  }`
}

function formatResponseTokenCountSlackLine(context: E2eJsonObject): string | undefined {
  if (typeof context.responseSearchTokensCount !== 'number') {
    return undefined
  }
  return `  responseTokens: ${context.responseSearchTokensCount}`
}

function formatGraphqlErrorsSlackLine(context: E2eJsonObject): string | undefined {
  if (context.responseHasErrors !== true) {
    return undefined
  }
  return `  graphqlErrors: ${(context.graphqlErrors as string[] | undefined)?.join('; ') ?? 'yes'}`
}

function formatStatusSlackLine(context: E2eJsonObject): string | undefined {
  if (context.status == null) {
    return undefined
  }
  return `  status: ${String(context.status)}`
}

function formatSearchQuerySlackLine(context: E2eJsonObject): string | undefined {
  return formatNonEmptyStringSlackLine(context, 'searchQuery', 'query', true)
}

function formatDebouncedSearchQuerySlackLine(context: E2eJsonObject): string | undefined {
  return formatNonEmptyStringSlackLine(context, 'debouncedSearchQuery', 'debounced', true)
}

function formatSearchRevampSlackLine(context: E2eJsonObject): string | undefined {
  return formatBooleanSlackLine(context, 'searchRevampEnabled', 'searchRevamp')
}

function formatLegacyOpenSlackLine(context: E2eJsonObject): string | undefined {
  return formatBooleanSlackLine(context, 'legacySearchOpen', 'legacyOpen')
}

function formatQuerySkippedSlackLine(context: E2eJsonObject): string | undefined {
  return formatBooleanSlackLine(context, 'querySkipped', 'querySkipped')
}

function formatTokensLoadingSlackLine(context: E2eJsonObject): string | undefined {
  return formatBooleanSlackLine(context, 'tokensLoading', 'tokensLoading')
}

function formatApolloErrorSlackLine(context: E2eJsonObject): string | undefined {
  return formatNonEmptyStringSlackLine(context, 'apolloError', 'apolloError')
}

function formatExpectedAddressSlackLine(context: E2eJsonObject): string | undefined {
  return formatNonEmptyStringSlackLine(context, 'expectedAddress', 'expected', true)
}

const UNIVERSAL_SEARCH_SLACK_LINE_FORMATTERS: UniversalSearchSlackLineFormatter[] = [
  formatRehydratedSlackLine,
  formatStubHitsSlackLine,
  formatSearchHistorySlackLine,
  formatGraphqlOperationSlackLine,
  formatSearchQuerySlackLine,
  formatDebouncedSearchQuerySlackLine,
  formatSearchRevampSlackLine,
  formatLegacyOpenSlackLine,
  formatQuerySkippedSlackLine,
  formatTokensLoadingSlackLine,
  formatTokenCountsSlackLine,
  formatResponseTokenCountSlackLine,
  formatGraphqlErrorsSlackLine,
  formatApolloErrorSlackLine,
  formatStatusSlackLine,
  formatExpectedAddressSlackLine,
]

export function formatUniversalSearchDiagnosticForSlack(
  context: E2eJsonObject | undefined,
): string[] {
  if (!context || typeof context !== 'object') {
    return []
  }
  return UNIVERSAL_SEARCH_SLACK_LINE_FORMATTERS.flatMap((formatLine) => {
    const line = formatLine(context)
    return line ? [line] : []
  })
}

export const UNIVERSAL_SEARCH_ISSUE_CODES_WITH_DIAGNOSTICS = new Set<string>([
  E2E_UNIVERSAL_SEARCH_ISSUE_CODES.HISTORY_EMPTY,
  E2E_UNIVERSAL_SEARCH_ISSUE_CODES.RECENT_ASSETS_FAILED,
  E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED,
  E2E_UNIVERSAL_SEARCH_ISSUE_CODES.PORTFOLIO_TOKEN_IDENTITY_INVALID,
])
