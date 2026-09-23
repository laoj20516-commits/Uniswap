import { expect, type Locator, type Page, type Response } from '@playwright/test'
import fs from 'fs'
import path from 'path'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { isPlaywrightGraphqlRequestUrl } from 'playwright/fixtures/graphql'
import { waitForPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import {
  GRAPHQL_E2E_RESPONSE_TIMEOUT_MS,
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  UNIVERSAL_SEARCH_LIVE_GRAPHQL_SLA_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import type { SearchHistoryDiagnosticSnapshot } from 'tracing/playwrightSearchHistoryDiagnostic.types'
import type { UniversalSearchUiDiagnosticSnapshot } from 'tracing/playwrightUniversalSearchDiagnostic.types'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TokenStandard } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UNI } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { searchbarTokenRowTestId, TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import { recordUniversalSearchE2eIssueViaPlaywright } from 'playwright/utils/playwrightE2eIssue'
import {
  buildUniversalSearchIssueContext,
  type UniversalSearchDiagnosticContext,
  type UniversalSearchNetworkDiagnosticContext,
} from 'utilities/src/e2e/universalSearchIssues'

/** Keep in sync with `packages/utilities/src/e2e/universalSearchIssues.ts` (Playwright cannot load that module graph). */
const E2E_UNIVERSAL_SEARCH_ISSUE_CODES = {
  HISTORY_EMPTY: 'UNIVERSAL_SEARCH_HISTORY_EMPTY',
  RECENT_ASSETS_FAILED: 'UNIVERSAL_SEARCH_RECENT_ASSETS_FAILED',
  TOKENS_WEB_FAILED: 'UNIVERSAL_SEARCH_TOKENS_WEB_FAILED',
  PORTFOLIO_TOKEN_IDENTITY_INVALID: 'PORTFOLIO_TOKEN_IDENTITY_INVALID',
} as const

const PORTFOLIO_BALANCES_FIXTURE = path.resolve(__dirname, '../mocks/graphql/PortfolioBalances/test_wallet.json')

const SEARCH_TOKEN_UNI_FIXTURE = path.resolve(__dirname, '../fixtures/search_token_uni.json')
const SEARCH_TOKEN_ETH_FIXTURE = path.resolve(__dirname, '../fixtures/search_token_eth_mainnet.json')
const RECENTLY_SEARCHED_ASSETS_FIXTURE = path.resolve(
  __dirname,
  '../fixtures/recently_searched_assets_uni_eth.json',
)

const UNI_MAINNET_ADDRESS = UNI[UniverseChainId.Mainnet].address
/** Matches `getNativeTokenDBAddress` for mainnet GraphQL `TokenWeb` / `TokenPrice` variables. */
const ETH_NATIVE_DB_ADDRESS = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

type UniversalSearchTdpTarget = 'uni' | 'eth_native'

const UNIVERSAL_SEARCH_TDP_GRAPHQL_FIXTURES: Record<
  UniversalSearchTdpTarget,
  {
    TokenWeb: string
    Token: string
    TokenProjects: string
    TokenPrice: string
    Tokens: string
  }
> = {
  uni: {
    TokenWeb: Mocks.TokenWeb.uni_mainnet,
    Token: Mocks.Token.uni_mainnet,
    TokenProjects: Mocks.TokenProjects.uni_mainnet,
    TokenPrice: Mocks.TokenPrice.uni_mainnet_empty,
    Tokens: Mocks.Tokens.uni_mainnet,
  },
  eth_native: {
    TokenWeb: Mocks.TokenWeb.eth_native,
    Token: Mocks.Token.eth_native,
    TokenProjects: Mocks.TokenProjects.eth_native,
    TokenPrice: Mocks.TokenPrice.eth_native_empty,
    Tokens: Mocks.Tokens.eth_native,
  },
}

/** GraphQL ops that share Token / TokenProjects fixtures for UNI + mainnet native ETH. */
const UNIVERSAL_SEARCH_TDP_OPERATION_FIXTURE_KEY: Record<string, keyof (typeof UNIVERSAL_SEARCH_TDP_GRAPHQL_FIXTURES)['uni']> = {
  TokenWeb: 'TokenWeb',
  Token: 'Token',
  TokenDetailsScreen: 'Token',
  TokenProjects: 'TokenProjects',
  TokenPrice: 'TokenPrice',
  Tokens: 'Tokens',
}

/** TDP chart/history ops: empty payload is enough for search E2E shell readiness. */
const UNIVERSAL_SEARCH_TDP_EMPTY_DATA_OPERATIONS = new Set([
  'TokenHistoricalVolumes',
  'TokenHistoricalTvls',
])

/** Never `route.continue()` these to live backend — Token resolver can wedge `/health` for minutes. */
const UNIVERSAL_SEARCH_NO_LIVE_BACKEND_GRAPHQL_OPERATIONS = new Set<string>([
  ...Object.keys(UNIVERSAL_SEARCH_TDP_OPERATION_FIXTURE_KEY),
  ...UNIVERSAL_SEARCH_TDP_EMPTY_DATA_OPERATIONS,
  'V2TokenTransactions',
  'V3TokenTransactions',
  'V4TokenTransactions',
  'V2Transactions',
  'V3Transactions',
  'V4Transactions',
  'V3Pool',
  'V4Pool',
  'V2Pair',
])

function emptyUniversalSearchGraphqlBody(operationName: string): string {
  switch (operationName) {
    case 'Token':
    case 'TokenWeb':
    case 'TokenDetailsScreen':
    case 'TokenPrice':
      return JSON.stringify({ data: { token: null } })
    case 'Tokens':
      return JSON.stringify({ data: { tokens: [] } })
    case 'TokenProjects':
      return JSON.stringify({ data: { tokenProjects: [] } })
    default:
      return JSON.stringify({ data: {} })
  }
}

async function blockLiveUniversalSearchSlowGraphql(
  route: { fulfill: (options: object) => Promise<void> },
  operationName: string,
): Promise<boolean> {
  if (!UNIVERSAL_SEARCH_NO_LIVE_BACKEND_GRAPHQL_OPERATIONS.has(operationName)) {
    return false
  }
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: emptyUniversalSearchGraphqlBody(operationName),
  })
  return true
}

/** Catch TDP pool/tx/chart ops (e.g. V3TokenTransactions) that embed UNI / native ETH in variables. */
async function blockLiveUniversalSearchTdpAddressGraphql(
  route: { fulfill: (options: object) => Promise<void> },
  operationName: string | undefined,
  postData: string,
): Promise<boolean> {
  if (!resolveUniversalSearchTdpTargetFromPostData(postData)) {
    return false
  }
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: emptyUniversalSearchGraphqlBody(operationName ?? ''),
  })
  return true
}

const UNIVERSAL_SEARCH_VIEWPORT = { width: 1280, height: 900 }
const LEGACY_SEARCH_CONTAINER = '[data-cy="nav-search-container"]'

function legacySearchDropdown(page: Page): Locator {
  return page.locator(LEGACY_SEARCH_CONTAINER).getByTestId('searchbar-dropdown')
}

export type { SearchHistoryDiagnosticSnapshot }

async function recordUniversalSearchTraceIssue(
  page: Page,
  code: string,
  message: string,
  context: UniversalSearchDiagnosticContext,
): Promise<void> {
  try {
    await recordUniversalSearchE2eIssueViaPlaywright(page, {
      severity: 'error',
      code,
      message,
      context: buildUniversalSearchIssueContext(context),
    })
  } catch {
    // Teardown may run after the page/context is already closed.
  }
}

async function markUniversalSearchStubHit(
  page: Page,
  operationName: 'SearchTokensWeb' | 'RecentlySearchedAssets',
): Promise<void> {
  try {
    await page.evaluate((op) => {
      window.__playwrightE2eUniversalSearchStubHits__ = {
        ...window.__playwrightE2eUniversalSearchStubHits__,
        [op]: true,
      }
    }, operationName)
  } catch {
    // Diagnostic-only: GraphQL route handlers can finish after navigation tears down the page.
  }
}

function readGraphqlResponseRequestId(response: { headers(): Record<string, string> } | null): string | undefined {
  if (!response) {
    return undefined
  }
  const headers = response.headers()
  return headers['x-request-id'] ?? headers['X-Request-Id']
}

async function readUniversalSearchUiDiagnostic(page: Page): Promise<UniversalSearchUiDiagnosticSnapshot | null> {
  return page.evaluate(() => window.__playwrightReadUniversalSearchDiagnostic__?.() ?? null)
}

async function readSearchTokensWebResponseDiagnostic(
  response: Response,
): Promise<UniversalSearchNetworkDiagnosticContext> {
  try {
    const json = (await response.json()) as {
      data?: {
        searchTokens?: Array<{
          chain?: string
          symbol?: string
          standard?: string
          address?: string | null
        }>
      }
      errors?: Array<{ message?: string }>
    }
    return {
      responseSearchTokensCount: json.data?.searchTokens?.length ?? 0,
      responseHasErrors: Boolean(json.errors?.length),
      graphqlErrors: json.errors?.map((entry) => entry.message).filter((message): message is string => Boolean(message)),
      responseSearchTokens: json.data?.searchTokens,
    }
  } catch {
    return { responseParseFailed: true }
  }
}

/** Production wire contract: mainnet native ETH is `address: null` + `standard: NATIVE`. */
function findMainnetNativeEthSearchToken(
  searchTokens: Array<{
    chain?: string
    symbol?: string
    standard?: string
    address?: string | null
  }> | undefined,
): boolean {
  return Boolean(
    searchTokens?.some(
      (token) =>
        token.chain === 'ETHEREUM' &&
        token.symbol === 'ETH' &&
        token.standard === TokenStandard.Native &&
        (token.address == null || token.address === NATIVE_CHAIN_ID),
    ),
  )
}

async function assertSearchTokensWebEthNativeWireContractFromDiagnostic(
  page: Page,
  mode: 'stub' | 'live',
  response: Response,
  diagnostic: UniversalSearchNetworkDiagnosticContext,
): Promise<void> {
  const searchTokens = diagnostic.responseSearchTokens as
    | Array<{ chain?: string; symbol?: string; standard?: string; address?: string | null }>
    | undefined
  if (findMainnetNativeEthSearchToken(searchTokens)) {
    return
  }
  await recordUniversalSearchTraceIssue(
    page,
    E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED,
    `SearchTokensWeb(${mode}) missing mainnet native ETH wire contract`,
    {
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: 'eth',
      status: response.status(),
      requestId: readGraphqlResponseRequestId(response),
      ...diagnostic,
    },
  )
  throw new Error(
    `SearchTokensWeb(${mode}) eth query missing mainnet native ETH (chain=ETHEREUM, symbol=ETH, standard=NATIVE, address=null)`,
  )
}

/** Stub-only: assert GraphQL route handlers served expected operations (not live backend). */
export async function assertUniversalSearchStubGraphqlHits(
  page: Page,
  expected: { searchTokensWeb?: boolean; recentlySearchedAssets?: boolean },
): Promise<void> {
  if (isUniversalSearchLiveBackendE2e()) {
    return
  }
  const hits = await page.evaluate(() => window.__playwrightE2eUniversalSearchStubHits__ ?? {})
  if (expected.searchTokensWeb && !hits.SearchTokensWeb) {
    throw new Error('Universal Search stub miss: SearchTokensWeb was not fulfilled by Playwright route')
  }
  if (expected.recentlySearchedAssets && !hits.RecentlySearchedAssets) {
    throw new Error(
      'Universal Search stub miss: RecentlySearchedAssets was not fulfilled by Playwright route',
    )
  }
}

function fulfillGraphqlFixture(route: { fulfill: (options: object) => Promise<void> }, fixturePath: string): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: fs.readFileSync(fixturePath, 'utf-8'),
  })
}

function normalizeGraphqlAddressForMatch(address: unknown): string {
  if (address == null || address === '') {
    return 'native'
  }
  const normalized = String(address).toLowerCase()
  if (normalized === 'native' || normalized === ETH_NATIVE_DB_ADDRESS) {
    return 'native'
  }
  return normalized
}

function resolveUniversalSearchTdpTarget(variables: {
  chain?: string
  address?: unknown
}): UniversalSearchTdpTarget | null {
  if (variables?.chain?.toUpperCase() !== 'ETHEREUM') {
    return null
  }
  const address = normalizeGraphqlAddressForMatch(variables.address)
  if (address === UNI_MAINNET_ADDRESS.toLowerCase()) {
    return 'uni'
  }
  if (address === 'native') {
    return 'eth_native'
  }
  return null
}

function resolveUniversalSearchTdpTargetFromProjects(variables: {
  contracts?: Array<{ chain?: string; address?: unknown }>
}): UniversalSearchTdpTarget | null {
  for (const contract of variables.contracts ?? []) {
    const target = resolveUniversalSearchTdpTarget({
      chain: contract?.chain,
      address: contract?.address,
    })
    if (target) {
      return target
    }
  }
  return null
}

function resolveUniversalSearchTdpTargetFromPostData(postData: string): UniversalSearchTdpTarget | null {
  const normalized = postData.toLowerCase()
  if (normalized.includes(UNI_MAINNET_ADDRESS.toLowerCase())) {
    return 'uni'
  }
  if (
    normalized.includes(ETH_NATIVE_DB_ADDRESS) ||
    normalized.includes('ethereum_native') ||
    (normalized.includes('"chain":"ethereum"') && /"address"\s*:\s*null/.test(normalized))
  ) {
    return 'eth_native'
  }
  return null
}

function resolveUniversalSearchTdpTargetForOperation(
  operationName: string,
  variables: Record<string, unknown>,
  postData: string,
): UniversalSearchTdpTarget | null {
  const fromVariables =
    operationName === 'TokenProjects' || operationName === 'Tokens'
      ? resolveUniversalSearchTdpTargetFromProjects(
          variables as { contracts?: Array<{ chain?: string; address?: unknown }> },
        )
      : resolveUniversalSearchTdpTarget(variables as { chain?: string; address?: unknown })

  return fromVariables ?? resolveUniversalSearchTdpTargetFromPostData(postData)
}

async function tryFulfillUniversalSearchTdpGraphql(
  route: { fulfill: (options: object) => Promise<void> },
  operationName: string,
  variables: Record<string, unknown>,
  postData: string,
): Promise<boolean> {
  const fixtureKey = UNIVERSAL_SEARCH_TDP_OPERATION_FIXTURE_KEY[operationName]
  const isEmptyDataOperation = UNIVERSAL_SEARCH_TDP_EMPTY_DATA_OPERATIONS.has(operationName)
  if (!fixtureKey && !isEmptyDataOperation) {
    return false
  }

  const target = resolveUniversalSearchTdpTargetForOperation(operationName, variables, postData)
  if (!target) {
    return false
  }

  if (isEmptyDataOperation) {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: {} }),
    })
    return true
  }

  const fixturePath = UNIVERSAL_SEARCH_TDP_GRAPHQL_FIXTURES[target][fixtureKey]
  await fulfillGraphqlFixture(route, fixturePath)
  return true
}

/** Native token id used in search history — same production constant as SuggestionRow / GraphQL Native. */
const SEARCH_HISTORY_NATIVE_ID = NATIVE_CHAIN_ID

/** Read searchHistory from in-app Redux hook (preferred) or localStorage fallback. */
export async function readSearchHistoryDiagnostic(page: Page): Promise<SearchHistoryDiagnosticSnapshot> {
  // Prefer sync Redux read for polling — Recent searches uses in-memory searchHistory.
  // Async flush+localForage can exceed the 5s poll budget under full-suite load and false-fail.
  return page.evaluate((nativeId) => {
    if (typeof window.__playwrightReadSearchHistoryDiagnostic__ === 'function') {
      return window.__playwrightReadSearchHistoryDiagnostic__()
    }

    const candidates = new Set<string>()
    for (const key of Object.keys(localStorage)) {
      if (key.includes('persist') && key.includes('interface')) {
        candidates.add(key)
      }
    }
    for (const storageKey of candidates) {
      const raw = localStorage.getItem(storageKey)
      if (!raw) {
        continue
      }
      try {
        let parsed: unknown = JSON.parse(raw)
        if (
          parsed &&
          typeof parsed === 'object' &&
          'value' in parsed &&
          (parsed as { value?: unknown }).value != null
        ) {
          const wrapped = (parsed as { value: unknown }).value
          parsed = typeof wrapped === 'string' ? JSON.parse(wrapped) : wrapped
        }
        const state = parsed as {
          searchHistory?: { results?: Array<{ type?: number; address?: string | null }> }
          _persist?: { rehydrated?: boolean }
        }
        const results = state?.searchHistory?.results ?? []
        const tokenAddresses = results
          .filter((entry) => entry?.type === 1)
          .map((entry) => {
            if (entry?.address) {
              return String(entry.address)
            }
            return nativeId
          })
        return {
          persistKey: storageKey,
          tokenAddresses,
          resultCount: results.length,
          rehydrated: state?._persist?.rehydrated ?? null,
          persistedTokenAddresses: tokenAddresses,
          persistedResultCount: results.length,
        }
      } catch {
        continue
      }
    }
    return {
      persistKey: null,
      tokenAddresses: [],
      resultCount: 0,
      rehydrated: null,
      persistedTokenAddresses: [],
      persistedResultCount: 0,
    }
  }, SEARCH_HISTORY_NATIVE_ID)
}

function searchHistoryIncludesToken(snapshot: SearchHistoryDiagnosticSnapshot, tokenAddress: string): boolean {
  const needle = String(tokenAddress ?? '').trim().toLowerCase()
  if (!needle) {
    return false
  }
  // Do not depend solely on NATIVE_CHAIN_ID import binding — diary showed false negatives while
  // Redux already held `NATIVE` (tokenAddresses=NATIVE,…). Match native aliases + both redux/persist pools.
  const isNativeNeedle =
    needle === 'native' ||
    needle === SEARCH_HISTORY_NATIVE_ID.toLowerCase() ||
    needle === ETH_NATIVE_DB_ADDRESS
  const addresses = [...(snapshot.tokenAddresses ?? []), ...(snapshot.persistedTokenAddresses ?? [])]
  return addresses.some((raw) => {
    if (raw == null || raw === '') {
      return isNativeNeedle
    }
    const addr = String(raw).trim().toLowerCase()
    if (isNativeNeedle) {
      return addr === 'native' || addr === SEARCH_HISTORY_NATIVE_ID.toLowerCase() || addr === ETH_NATIVE_DB_ADDRESS
    }
    return addr === needle
  })
}

/**
 * After clicking a search result, assert redux searchHistory contains the token.
 * Records `UNIVERSAL_SEARCH_HISTORY_*` issues into the E2E trace ring for run diary / Slack.
 */
export async function assertPersistedSearchHistoryIncludesToken(
  page: Page,
  tokenAddress: string,
  options?: { timeoutMs?: number },
): Promise<SearchHistoryDiagnosticSnapshot> {
  // Navigation + Redux write can land just after expect.poll's deadline; allow a full page-ready budget.
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  let lastSnapshot: SearchHistoryDiagnosticSnapshot = {
    persistKey: null,
    tokenAddresses: [],
    resultCount: 0,
    rehydrated: null,
    persistedTokenAddresses: [],
    persistedResultCount: 0,
  }

  try {
    await expect
      .poll(
        async () => {
          lastSnapshot = await readSearchHistoryDiagnostic(page)
          return searchHistoryIncludesToken(lastSnapshot, tokenAddress)
        },
        { timeout: timeoutMs, intervals: [100, 250, 500] },
      )
      .toBe(true)
  } catch {
    // In-flight poll after deadline may have already written history — confirm before failing.
    lastSnapshot = await readSearchHistoryDiagnostic(page).catch(() => lastSnapshot)
    if (searchHistoryIncludesToken(lastSnapshot, tokenAddress)) {
      return lastSnapshot
    }
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.HISTORY_EMPTY, 'searchHistory missing token after click', {
      expectedAddress: tokenAddress,
      graphqlOperation: 'RecentlySearchedAssets',
      ...lastSnapshot,
    })
    throw new Error(
      `searchHistory missing token ${tokenAddress} after click (reduxCount=${lastSnapshot.resultCount}, ` +
        `persistKey=${lastSnapshot.persistKey ?? 'none'}, persistedCount=${lastSnapshot.persistedResultCount}, ` +
        `tokenAddresses=${lastSnapshot.tokenAddresses.join(',') || 'none'})`,
    )
  }

  return lastSnapshot
}

/** Click a search row, wait for navigation, then assert in-memory search history. */
export async function clickUniversalSearchResultRow(
  page: Page,
  row: Locator,
  options: { expectedUrl: RegExp; tokenAddress: string },
): Promise<void> {
  await row.click()
  await page.waitForURL(options.expectedUrl, { timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  await assertPersistedSearchHistoryIncludesToken(page, options.tokenAddress)
}

function isRecentlySearchedAssetsRequest(request: {
  url: () => string
  postData?: () => string | null
  postDataBuffer?: () => Buffer | null
}): boolean {
  if (!isPlaywrightGraphqlRequestUrl(request.url())) {
    return false
  }
  const postData = getGraphqlRequestPostData(request)
  if (postData == null) {
    return false
  }
  try {
    return JSON.parse(postData).operationName === 'RecentlySearchedAssets'
  } catch {
    return false
  }
}

function resolveRecentlySearchedAssetsTimeoutMs(): number {
  return isUniversalSearchLiveBackendE2e() ? UNIVERSAL_SEARCH_LIVE_GRAPHQL_SLA_MS : GRAPHQL_E2E_RESPONSE_TIMEOUT_MS
}

/** Wait for RecentlySearchedAssets GraphQL (stub or live) and assert HTTP 200. */
export async function waitForRecentlySearchedAssetsGraphql(page: Page): Promise<void> {
  const request = await page.waitForRequest(isRecentlySearchedAssetsRequest, {
    timeout: resolveRecentlySearchedAssetsTimeoutMs(),
  })
  const response = await request.response()
  if (!response || response.status() !== 200) {
    const diagnostic = await readSearchHistoryDiagnostic(page)
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.RECENT_ASSETS_FAILED, 'RecentlySearchedAssets failed', {
      status: response?.status() ?? 'no-response',
      graphqlOperation: 'RecentlySearchedAssets',
      requestId: readGraphqlResponseRequestId(response),
      ...diagnostic,
    })
    throw new Error(
      `RecentlySearchedAssets failed: status=${response?.status() ?? 'no-response'} history=${JSON.stringify(diagnostic)}`,
    )
  }
}

/**
 * Swap route: full navbar + search after Statsig gate (production E2E path).
 * Landing `/` can delay navbar until Statsig init; search specs target swap shell parity.
 */
function universalSearchPath(pathname = '/swap'): string {
  const searchRevampOff = getFeatureFlagName(FeatureFlags.SearchRevamp)
  const base = pathname.includes('?')
    ? `${pathname}&featureFlagOverrideOff=${searchRevampOff}`
    : `${pathname}?featureFlagOverrideOff=${searchRevampOff}`
  return withPlaywrightE2eQuery(base)
}

function getGraphqlRequestPostData(request: { postData?: () => string | null; postDataBuffer?: () => Buffer | null }): string | null {
  const buffer = request.postDataBuffer?.()
  if (buffer && buffer.length > 0) {
    return buffer.toString('utf-8')
  }
  return request.postData?.() ?? null
}

function isSearchTokensWebRequest(postData: string, query: string): boolean {
  try {
    const { operationName, variables } = JSON.parse(postData) as {
      operationName?: string
      variables?: { searchQuery?: string }
    }
    return (
      operationName === 'SearchTokensWeb' &&
      String(variables?.searchQuery ?? '').toLowerCase() === query.toLowerCase()
    )
  } catch {
    return false
  }
}

type UniversalSearchGraphqlRouteMode = 'full-stub' | 'live-search-tdp-isolation'

/** Per-page mode for a single GraphQL route handler (avoids Playwright LIFO `continue()` → stale stub). */
const universalSearchGraphqlRouteModeByPage = new WeakMap<Page, UniversalSearchGraphqlRouteMode>()
const universalSearchGraphqlRouteInstalled = new WeakSet<Page>()

async function setUniversalSearchGraphqlRouteMode(
  page: Page,
  mode: UniversalSearchGraphqlRouteMode,
): Promise<void> {
  universalSearchGraphqlRouteModeByPage.set(page, mode)
  await page.evaluate((registeredMode) => {
    window.__playwrightUniversalSearchGraphqlStub__ = registeredMode
  }, mode)
}

async function registerUniversalSearchGraphqlRoute(
  page: Page,
  mode: UniversalSearchGraphqlRouteMode,
): Promise<void> {
  await setUniversalSearchGraphqlRouteMode(page, mode)
  if (universalSearchGraphqlRouteInstalled.has(page)) {
    return
  }
  universalSearchGraphqlRouteInstalled.add(page)
  await page.route((url) => isPlaywrightGraphqlRequestUrl(url), async (route) => {
    const activeMode = universalSearchGraphqlRouteModeByPage.get(page) ?? 'full-stub'
    await handleUniversalSearchGraphqlRoute(page, route, activeMode)
  })
}

async function fulfillUniversalSearchGraphqlEmpty(route: { fulfill: (options: object) => Promise<void> }): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: {} }),
  })
}

async function handleUniversalSearchGraphqlRoute(
  page: Page,
  route: { fulfill: (options: object) => Promise<void>; continue: () => Promise<void>; request: () => { postData?: () => string | null; postDataBuffer?: () => Buffer | null } },
  mode: UniversalSearchGraphqlRouteMode,
): Promise<void> {
  const postData = getGraphqlRequestPostData(route.request())
  if (!postData) {
    if (mode === 'live-search-tdp-isolation') {
      await route.continue()
      return
    }
    await fulfillUniversalSearchGraphqlEmpty(route)
    return
  }
  try {
    const parsed = JSON.parse(postData) as {
      operationName?: string
      variables?: Record<string, unknown> & { searchQuery?: string }
    }
    const { operationName } = parsed
    const variables = parsed.variables ?? {}
    if (operationName === 'SearchTokensWeb') {
      if (mode === 'live-search-tdp-isolation') {
        await route.continue()
        return
      }
      const query = String(parsed.variables?.searchQuery ?? '').toLowerCase()
      if (query.includes('uni')) {
        await fulfillGraphqlFixture(route, SEARCH_TOKEN_UNI_FIXTURE)
        void markUniversalSearchStubHit(page, 'SearchTokensWeb')
        return
      }
      if (query.includes('eth')) {
        await fulfillGraphqlFixture(route, SEARCH_TOKEN_ETH_FIXTURE)
        void markUniversalSearchStubHit(page, 'SearchTokensWeb')
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { searchTokens: [] } }),
      })
      void markUniversalSearchStubHit(page, 'SearchTokensWeb')
      return
    }
    if (operationName === 'RecentlySearchedAssets') {
      if (mode === 'live-search-tdp-isolation') {
        await route.continue()
        return
      }
      await fulfillGraphqlFixture(route, RECENTLY_SEARCHED_ASSETS_FIXTURE)
      void markUniversalSearchStubHit(page, 'RecentlySearchedAssets')
      return
    }
    if (operationName === 'QuickTokenBalancesWeb' || operationName === 'PortfolioBalances') {
      await fulfillGraphqlFixture(route, PORTFOLIO_BALANCES_FIXTURE)
      return
    }
    if (operationName && (await tryFulfillUniversalSearchTdpGraphql(route, operationName, variables, postData))) {
      return
    }
    if (operationName && (await blockLiveUniversalSearchSlowGraphql(route, operationName))) {
      return
    }
    if (await blockLiveUniversalSearchTdpAddressGraphql(route, operationName, postData)) {
      return
    }
  } catch {
    // fall through to mode-specific default
  }
  if (mode === 'live-search-tdp-isolation') {
    await fulfillUniversalSearchGraphqlEmpty(route)
    return
  }
  await fulfillUniversalSearchGraphqlEmpty(route)
}

/** Stub search + TDP isolation (default Universal Search E2E — fast UI closed loop). */
export async function stubUniversalSearchGraphql(page: Page): Promise<void> {
  await registerUniversalSearchGraphqlRoute(page, 'full-stub')
}

/**
 * Live search contract run: `SearchTokensWeb` + `RecentlySearchedAssets` hit local backend;
 * TDP/pool/tx GraphQL stay stubbed so serial tests do not wedge `/health`.
 */
export async function stubUniversalSearchLiveTdpIsolationGraphql(page: Page): Promise<void> {
  await registerUniversalSearchGraphqlRoute(page, 'live-search-tdp-isolation')
}

/**
 * Per-worker GraphQL mode for Universal Search helpers.
 *
 * Stub vs live is **only** selected by which prepare helper the suite calls:
 * - {@link prepareUniversalSearchPage} → always stub
 * - {@link prepareUniversalSearchLiveBackendPage} → always live
 *
 * Do **not** read or mutate `process.env.PLAYWRIGHT_E2E_LIVE_SEARCH` here — that poisoned later
 * stub suites in the same Playwright worker after the live-backend file ran.
 */
type UniversalSearchE2eMode = 'stub' | 'live'
let universalSearchE2eMode: UniversalSearchE2eMode = 'stub'

export function isUniversalSearchLiveBackendE2e(): boolean {
  return universalSearchE2eMode === 'live'
}

let universalSearchLiveBackendGatePassed = false

async function assertUniversalSearchLiveBackendGateOnce(page: Page): Promise<void> {
  if (universalSearchLiveBackendGatePassed) {
    return
  }
  await waitForPlaywrightE2eStackReady(page, SWAP_E2E_PAGE_READY_TIMEOUT_MS)
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Playwright gate runs via tsx child (CJS interop)
  const { runUniversalSearchLiveBackendGate } = require('../../../playwright/gate-universal-search-live.mjs') as {
    runUniversalSearchLiveBackendGate: () => void
  }
  runUniversalSearchLiveBackendGate()
  universalSearchLiveBackendGatePassed = true
}

/**
 * Live-backend Universal Search closed loop (production SearchTokensWeb + RecentlySearchedAssets).
 * Always runs the backend gate once per worker — used by `UniversalSearch.liveBackend.e2e.test.ts`
 * in the default `playwright:test` suite.
 */
export async function prepareUniversalSearchLiveBackendPage(page: Page, path = '/swap'): Promise<void> {
  universalSearchE2eMode = 'live'
  await stubUniversalSearchLiveTdpIsolationGraphql(page)
  await assertUniversalSearchLiveBackendGateOnce(page)
  await prepareUniversalSearchPageShell(page, path)
}

/** Stub GraphQL closed loop — never upgrades to live based on worker env leftovers. */
export async function prepareUniversalSearchPage(page: Page, path = '/swap'): Promise<void> {
  universalSearchE2eMode = 'stub'
  await stubUniversalSearchGraphql(page)
  await prepareUniversalSearchPageShell(page, path)
}

async function prepareUniversalSearchPageShell(page: Page, path = '/swap'): Promise<void> {
  await page.setViewportSize(UNIVERSAL_SEARCH_VIEWPORT)
  if (!isUniversalSearchLiveBackendE2e()) {
    await waitForPlaywrightE2eStackReady(page, SWAP_E2E_PAGE_READY_TIMEOUT_MS)
  }
  const url = universalSearchPath(path)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })

    if (path.includes('/swap')) {
      await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
        timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
      })
    }

    await expect(page.locator(LEGACY_SEARCH_CONTAINER)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  } catch (error) {
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.PORTFOLIO_TOKEN_IDENTITY_INVALID, 'Universal search page shell failed to load', {
      path,
      url,
      pageUrl: page.url(),
      error: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

/**
 * Serial suite teardown: navigate back to swap after TDP/explore so webpack can finish
 * incremental compile before the next test. Readiness is asserted in `prepareUniversalSearchPage`
 * (beforeEach), not here — mid-compile swap shell may not expose ChooseInputToken yet.
 */
export async function returnToUniversalSearchSwapShell(page: Page): Promise<void> {
  const url = universalSearchPath('/swap')
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
  } catch (error) {
    await recordUniversalSearchTraceIssue(
      page,
      E2E_UNIVERSAL_SEARCH_ISSUE_CODES.PORTFOLIO_TOKEN_IDENTITY_INVALID,
      'Failed to navigate back to swap shell after universal search (non-fatal teardown)',
      {
        url,
        pageUrl: page.url(),
        error: error instanceof Error ? error.message : String(error),
      },
    )
  }
}

/** SearchRevamp modal trigger, expanded input, or legacy icon-only affordance. */
export function universalSearchAffordance(page: Page): Locator {
  return page
    .getByTestId(TestID.NavSearchInput)
    .or(page.locator('[data-cy="nav-search-icon"]').first())
}

/** Open legacy navbar search dropdown (empty query → recent searches). */
export async function openUniversalSearch(page: Page): Promise<void> {
  const container = page.locator(LEGACY_SEARCH_CONTAINER)
  const legacyInput = container.locator('input')
  const searchIcon = container.locator('[data-cy="nav-search-icon"]').first()

  // Match Cypress / production: below 1560px the bar is icon-only until expanded.
  if (await legacyInput.isVisible().catch(() => false)) {
    await legacyInput.click()
  } else {
    await searchIcon.click()
    await expect(legacyInput).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
    await legacyInput.click()
  }

  const recentAssetsRequest = page.waitForRequest(isRecentlySearchedAssetsRequest, {
    timeout: resolveRecentlySearchedAssetsTimeoutMs(),
  })

  await legacyInput.fill('')

  const request = await recentAssetsRequest.catch(() => null)
  if (request) {
    const response = await request.response()
    if (!response || response.status() !== 200) {
      const diagnostic = await readSearchHistoryDiagnostic(page)
      await recordUniversalSearchTraceIssue(
        page,
        E2E_UNIVERSAL_SEARCH_ISSUE_CODES.RECENT_ASSETS_FAILED,
        'RecentlySearchedAssets stub/live failed on open',
        {
          status: response?.status() ?? 'no-response',
          graphqlOperation: 'RecentlySearchedAssets',
          requestId: readGraphqlResponseRequestId(response),
          ...diagnostic,
        },
      )
    }
  }

  await expect(legacySearchDropdown(page)).toBeVisible({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
}

/** Search input in modal (`ExploreSearchInput`) or legacy navbar container. */
export function universalSearchInput(page: Page): Locator {
  return page.locator(`${LEGACY_SEARCH_CONTAINER} input`)
}

async function ensureLegacySearchDropdownOpen(page: Page, context: UniversalSearchDiagnosticContext): Promise<void> {
  const dropdown = legacySearchDropdown(page)
  if (await dropdown.isVisible()) {
    return
  }
  // Production gate: inline input only mounts at ≥1560px; below that the icon expands the bar.
  const container = page.locator(LEGACY_SEARCH_CONTAINER)
  const legacyInput = container.locator('input')
  const searchIcon = container.locator('[data-cy="nav-search-icon"]').first()
  if (!(await legacyInput.isVisible().catch(() => false))) {
    await searchIcon.click()
    await expect(legacyInput).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  }
  await legacyInput.click()
  try {
    await expect(dropdown).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  } catch (error) {
    await recordUniversalSearchTraceIssue(
      page,
      E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED,
      'Legacy search dropdown failed to open',
      {
        ...context,
        graphqlOperation: 'LegacySearchDropdown',
      },
    )
    throw error
  }
}

async function assertLiveSearchTokensWebResponse(
  response: Response | null,
  query: string,
  page: Page,
): Promise<void> {
  if (!response || response.status() !== 200) {
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED, 'SearchTokensWeb live backend failed', {
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: query,
      status: response?.status() ?? 'no-response',
      requestId: readGraphqlResponseRequestId(response),
    })
    throw new Error(`SearchTokensWeb live backend failed: status=${response?.status() ?? 'no-response'} query=${query}`)
  }

  const responseDiagnostic = await readSearchTokensWebResponseDiagnostic(response)
  const tokenCount = Number(responseDiagnostic.responseSearchTokensCount ?? 0)
  if (tokenCount <= 0) {
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED, 'SearchTokensWeb live backend returned no rows', {
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: query,
      status: response.status(),
      requestId: readGraphqlResponseRequestId(response),
      ...responseDiagnostic,
    })
    throw new Error(`SearchTokensWeb live backend returned no rows for query=${query}`)
  }
  if (query.toLowerCase().includes('eth')) {
    await assertSearchTokensWebEthNativeWireContractFromDiagnostic(page, 'live', response, responseDiagnostic)
  }
}

/** Type into navbar search and wait for debounced `SearchTokensWeb` (legacy path). */
export async function fillUniversalSearchQuery(page: Page, query: string): Promise<void> {
  const legacyInput = universalSearchInput(page)
  const graphqlTimeoutMs = isUniversalSearchLiveBackendE2e()
    ? UNIVERSAL_SEARCH_LIVE_GRAPHQL_SLA_MS
    : GRAPHQL_E2E_RESPONSE_TIMEOUT_MS

  await ensureLegacySearchDropdownOpen(page, { searchQuery: query, phase: 'before-fill' })
  await legacyInput.fill('')

  // Prefer waitForResponse over request.response(): with stacked/continued Playwright routes,
  // Request.response() can hang even after Apollo already completed (diary: COMPLETED + timeout).
  const responsePromise = page.waitForResponse(
    (response) => {
      if (!isPlaywrightGraphqlRequestUrl(response.url()) || response.status() !== 200) {
        return false
      }
      const postData = getGraphqlRequestPostData(response.request())
      return postData != null && isSearchTokensWebRequest(postData, query)
    },
    { timeout: graphqlTimeoutMs },
  )

  await legacyInput.fill(query)

  let response: Response
  try {
    response = await responsePromise
  } catch (error) {
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED, 'SearchTokensWeb response not observed', {
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: query,
      status: 'no-response',
      message: error instanceof Error ? error.message : String(error),
    })
    throw error
  }

  if (isUniversalSearchLiveBackendE2e()) {
    await assertLiveSearchTokensWebResponse(response, query, page)
    await expectVisibleSearchResultRowForQuery(page, query, UNIVERSAL_SEARCH_LIVE_GRAPHQL_SLA_MS)
    return
  }

  if (!response || response.status() !== 200) {
    await recordUniversalSearchTraceIssue(page, E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED, 'SearchTokensWeb failed', {
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: query,
      status: response?.status() ?? 'no-response',
      requestId: readGraphqlResponseRequestId(response),
    })
    throw new Error(
      `SearchTokensWeb failed: status=${response?.status() ?? 'no-response'} query=${query}`,
    )
  }

  const stubResponseDiagnostic = await readSearchTokensWebResponseDiagnostic(response)
  if (query.toLowerCase().includes('eth')) {
    await assertSearchTokensWebEthNativeWireContractFromDiagnostic(
      page,
      'stub',
      response,
      stubResponseDiagnostic,
    )
  }

  try {
    // Must match the active query — any `searchbar-token-row-*` also matches recent-search UNI
    // while eth results are still suspended/missing (false green before ethRow timeout).
    await expectVisibleSearchResultRowForQuery(page, query, GRAPHQL_E2E_RESPONSE_TIMEOUT_MS)
  } catch (error) {
    const [historyDiagnostic, uiDiagnostic] = await Promise.all([
      readSearchHistoryDiagnostic(page),
      readUniversalSearchUiDiagnostic(page),
    ])
    await recordUniversalSearchTraceIssue(
      page,
      E2E_UNIVERSAL_SEARCH_ISSUE_CODES.TOKENS_WEB_FAILED,
      'SearchTokensWeb completed but no token rows rendered',
      {
        graphqlOperation: 'SearchTokensWeb',
        searchQuery: query,
        status: response.status(),
        requestId: readGraphqlResponseRequestId(response),
        ...historyDiagnostic,
        ...(uiDiagnostic ?? {}),
        ...stubResponseDiagnostic,
      },
    )
    throw error
  }
}

/**
 * Wait for the token row that corresponds to the typed query — not an arbitrary recent-search row.
 */
async function expectVisibleSearchResultRowForQuery(
  page: Page,
  query: string,
  timeoutMs: number,
): Promise<void> {
  const normalized = query.toLowerCase()
  if (normalized.includes('eth')) {
    await expect(universalSearchTokenRow(page, 'ETHEREUM', NATIVE_CHAIN_ID, 'ETH')).toBeVisible({
      timeout: timeoutMs,
    })
    return
  }
  if (normalized.includes('uni')) {
    await expect(universalSearchTokenRow(page, 'ETHEREUM', UNI_MAINNET_ADDRESS, 'UNI')).toBeVisible({
      timeout: timeoutMs,
    })
    return
  }
  await expect(page.locator('[data-testid^="searchbar-token-row-"]').first()).toBeVisible({
    timeout: timeoutMs,
  })
}

function chainNameToChainId(chain: string): UniverseChainId {
  if (chain === 'ETHEREUM') {
    return UniverseChainId.Mainnet
  }
  throw new Error(`Unsupported search chain for E2E: ${chain}`)
}

/** Match `SuggestionRow` test ids: EVM lowercase; native keeps `NATIVE` (GraphQL `TokenStandard.Native`). */
function normalizeSearchTokenRowAddress(address: string): string {
  if (address.toLowerCase() === NATIVE_CHAIN_ID.toLowerCase()) {
    return NATIVE_CHAIN_ID
  }
  return address.toLowerCase()
}

/**
 * Token row in search results — legacy `searchbar-token-row-*` or SearchRevamp `token-option-*`.
 * Pass `symbol` when SearchRevamp modal lists rows via `TokenOptionItem`.
 */
export function universalSearchTokenRow(
  page: Page,
  chain: string,
  address: string,
  symbol?: string,
): Locator {
  const legacy = page.getByTestId(searchbarTokenRowTestId(chain, normalizeSearchTokenRowAddress(address)))
  if (!symbol) {
    return legacy
  }
  const chainId = chainNameToChainId(chain)
  const revamp = page.getByTestId(tokenOptionTestId(chainId, symbol))
  return legacy.or(revamp)
}

export { NATIVE_CHAIN_ID, UniverseChainId, tokenOptionTestId }
