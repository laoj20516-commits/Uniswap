/**
 * TokenProject.tokens field resolution service.
 *
 * Production-aligned strategy (matches cacheWarmup + tokenProjectsService + official gateway):
 * 1. Parent tokens / layer cache / TokenProject cache
 * 2. projectId → tokens index (getTokensByProjectId) — all id formats, including CHAIN:ADDRESS
 * 3. Local project.tokens from getTokenProjectData
 * 4. Official upstream TokenProjects (when enabled)
 * 5. Native gas assets: multi-chain on high-frequency chains only
 * 6. Non-native: single-chain lookup only — never blind-probe L2 with the same EVM address
 *
 * Coalesces concurrent lookups per projectId (same pattern as tokenProjectBatchService).
 *
 * @module tokenProjectTokensService
 */

import type { Chain } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { Currency, GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import type { BatchMultiChainTokenQueryResult } from '../utils/batchQuery.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../utils/CacheTTL.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import {
  AddressValidator,
  isValidTokenProjectNestedToken,
  resolveGraphqlChainFromTokenFields,
} from '../utils/validation.js'
import { getChainFromChainId, VALID_CHAINS, validateChain } from './chainService.js'
import { getLocalTokenForLookup, getTokensByProjectId } from './localDataService.js'
import { parseProjectId } from './tokenProjectService.js'

export type TokenProjectTokensList = ResolversParentTypes['TokenProject']['tokens']

export interface ResolveTokenProjectTokensInput {
  projectId: string
  parentProject?: ResolversParentTypes['TokenProject'] | null
  sortCurrency?: Currency
  context?: Record<string, unknown>
  /** Per-request inflight map (GraphQLContext._tokenProjectTokensInflight). Never use a global map. */
  requestInflight?: Map<string, Promise<TokenProjectTokensList>>
}

/** Test-only global inflight fallback when requestInflight is omitted. */
const projectTokensInflightForTests = new Map<string, Promise<TokenProjectTokensList>>()

const TOKEN_PROJECT_TOKENS_BATCH_SIZE = (() => {
  const fromEnv = Number(process.env.TOKEN_PROJECT_TOKENS_BATCH_SIZE)
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 50
})()

const TOKEN_PROJECT_TOKENS_BATCH_CONCURRENCY = (() => {
  const fromEnv = Number(process.env.TOKEN_PROJECT_TOKENS_BATCH_CONCURRENCY)
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 5
})()

const BATCH_FETCH_TIMEOUT_MS = (() => {
  const fromEnv = Number(process.env.TOKEN_PROJECT_TOKENS_BATCH_TIMEOUT_MS)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  return process.env.NODE_ENV === 'development' ? 8_000 : 10_000
})()

/** Return partial index/local tokens without waiting for full batch (stale-while-revalidate). */
const PARTIAL_RETURN_MS = (() => {
  const fromEnv = Number(process.env.TOKEN_PROJECT_TOKENS_PARTIAL_RETURN_MS)
  if (Number.isFinite(fromEnv) && fromEnv >= 0) {
    return fromEnv
  }
  return 2_500
})()

const HIGH_FREQUENCY_CHAINS = [
  'ETHEREUM',
  'POLYGON',
  'ARBITRUM',
  'BASE',
  'OPTIMISM',
  'BNB',
  'AVALANCHE',
  'CELO',
  'BLAST',
  'ZKSYNC',
] as Chain[]

function filterValidNestedProjectTokens(
  tokens: TokenProjectTokensList | undefined,
): TokenProjectTokensList {
  if (!tokens?.length) {
    return []
  }
  return tokens.filter((t) => {
    if (!t?.id || !t?.chain) {
      return false
    }
    const resolvedChain = resolveGraphqlChainFromTokenFields(t.chain)
    if (!resolvedChain) {
      return false
    }
    const standard = (t as { standard?: string | null }).standard
    return isValidTokenProjectNestedToken(resolvedChain, t.address ?? null, standard)
  })
}

function normalizeDecimals(raw: unknown): number {
  if (raw == null) {
    return 18
  }
  if (typeof raw === 'number' && !isNaN(raw) && raw >= 0 && raw <= 255) {
    return Math.floor(raw)
  }
  const parsed = parseInt(String(raw), 10)
  if (!isNaN(parsed) && parsed >= 0 && parsed <= 255) {
    return parsed
  }
  return 18
}

function normalizeNestedTokenAddress(
  address: string | null | undefined,
  standard?: string | null,
): string | undefined {
  if (standard === 'NATIVE' || standard === TokenStandard.Native) {
    return TokenStandard.Native as string
  }
  if (address == null || address === '') {
    return undefined
  }
  return address
}

function mapTokenProjectTokenEntry(
  t: TokenProjectTokensList[number],
): TokenProjectTokensList[number] | null {
  if (!t?.id || !t?.chain) {
    return null
  }
  const resolvedChain = resolveGraphqlChainFromTokenFields(t.chain)
  if (!resolvedChain) {
    return null
  }
  const standard = (t as { standard?: string | null }).standard
  const address = normalizeNestedTokenAddress(t.address, standard)
  // Rewrite legacy "1:0x…" ids to GraphQL "ETHEREUM:0x…"
  let id = t.id
  if (typeof id === 'string' && id.includes(':')) {
    const parts = id.split(':')
    const chainFromId = resolveGraphqlChainFromTokenFields(parts[0]) ?? resolvedChain
    id = `${chainFromId}:${parts.slice(1).join(':')}`
  } else if (address != null) {
    id = `${resolvedChain}:${address}`
  } else {
    id = `${resolvedChain}:${id}`
  }
  return {
    id,
    chain: resolvedChain,
    address,
    symbol: t.symbol ?? undefined,
    name: t.name ?? undefined,
    decimals: normalizeDecimals((t as { decimals?: unknown }).decimals),
    standard: standard ?? undefined,
    __typename: GraphQLTypename.Token,
  } as TokenProjectTokensList[number]
}

function mapParentTokens(parentTokens: TokenProjectTokensList): TokenProjectTokensList {
  const out = parentTokens
    .map(mapTokenProjectTokenEntry)
    .filter((t): t is TokenProjectTokensList[number] => t !== null && !!t.id && !!t.chain)
  return filterValidNestedProjectTokens(out)
}

function validateCachedTokens(
  cached: TokenProjectTokensList,
  cacheKey: string,
  context?: Record<string, unknown>,
): TokenProjectTokensList {
  const validatedTokens = cached
    .map(mapTokenProjectTokenEntry)
    .filter((token): token is TokenProjectTokensList[number] => token !== null)

  if (validatedTokens.length !== cached.length) {
    getLogger().warn('tokenProjectTokensService: Some cached tokens were invalid, updating cache', {
      ...context,
      originalCount: cached.length,
      validatedCount: validatedTokens.length,
    })
    setCached(cacheKey, validatedTokens, getTTLByKeySync(cacheKey))
  }
  return filterValidNestedProjectTokens(validatedTokens)
}

function logBatchFailure(
  outcome: Extract<BatchMultiChainTokenQueryResult, { success: false }>,
  projectId: string,
  partialCount: number,
  context?: Record<string, unknown>,
): void {
  getLogger().warn(
    partialCount > 0
      ? 'tokenProjectTokensService: batch token query failed, returning partial local/cache tokens'
      : 'tokenProjectTokensService: batch token query failed, returning empty tokens',
    {
      projectId,
      failureKind: outcome.failureKind,
      message: outcome.message,
      chains: outcome.chains,
      partialCount,
      ...context,
    },
  )
}

function filterContractsForBatchQuery(
  contracts: Array<{ chain: Chain; address: string }>,
  isNativeToken: boolean,
): Array<{ chain: Chain; address: string }> {
  return contracts.filter((c) => {
    if (AddressValidator.isSolana(c.chain)) {
      return false
    }
    const addr = c.address ?? ''
    if (isNativeToken && addr === '') {
      return true
    }
    return isValidTokenProjectNestedToken(c.chain, addr, undefined)
  })
}

function cacheAndReturnNestedTokens(
  tokens: TokenProjectTokensList,
  cacheKey: string,
): TokenProjectTokensList {
  const filtered = filterValidNestedProjectTokens(tokens)
  if (filtered.length > 0) {
    setCached(cacheKey, filtered, getTTLByKeySync(cacheKey))
  }
  return filtered
}

/**
 * Map queryTokens / cache entry to nested TokenProject.tokens shape (aligned with cacheWarmup).
 * Native tokens use standard NATIVE + address "NATIVE"; entity cache is skipped for empty address.
 */
async function mapQueriedTokenToNestedEntry(
  queriedToken: ResolversParentTypes['Token'] | null | undefined,
  chain: Chain,
  contractAddress: string,
  isNativeToken: boolean,
  fallbackAddress?: string,
): Promise<TokenProjectTokensList[number] | null> {
  if (!chain) {
    return null
  }

  let token = queriedToken
  if (!token) {
    const { getTypedCacheFromMemory } = await import('../utils/cache-types.js')
    const addressForCache = contractAddress ?? ''
    const tokenCacheKey = CacheKeys.token({ chain, address: addressForCache })
    token =
      (getTypedCacheFromMemory('Token', tokenCacheKey) as ResolversParentTypes['Token'] | null) ??
      undefined
  }

  if (!token) {
    return null
  }

  const addressForLookup = contractAddress ?? ''
  const tokenStandard = (token as { standard?: string | null }).standard
  const isNative =
    isNativeToken ||
    AddressValidator.isChainOnlyForLookup(addressForLookup) ||
    tokenStandard === TokenStandard.Native ||
    tokenStandard === 'NATIVE'

  const address = isNative
    ? (TokenStandard.Native as string)
    : token.address || contractAddress || fallbackAddress || ''
  if (!address || address.trim() === '') {
    return null
  }

  return {
    id: token.id || `${chain}:${address}`,
    chain,
    address,
    symbol: token.symbol ?? undefined,
    name: token.name ?? undefined,
    decimals: normalizeDecimals(token.decimals),
    ...(isNative ? { standard: TokenStandard.Native } : {}),
    __typename: GraphQLTypename.Token,
  } as TokenProjectTokensList[number]
}

async function sortTokensByMarket(
  tokens: TokenProjectTokensList,
  sortCurrency: Currency | undefined,
  context?: Record<string, unknown>,
): Promise<TokenProjectTokensList> {
  if (!sortCurrency || tokens.length <= 1) {
    return tokens
  }
  const localSorted = sortTokensByLocalMarket(tokens)
  if (localSorted != null) {
    return localSorted
  }
  try {
    const { batchQueryTokenMarkets } = await import('../utils/batchTokenMarket.js')
    const tokenIdentifiers = tokens
      .map((token) => ({
        chain: token.chain,
        address: token.address || '',
        id: token.id,
      }))
      .filter((t) => t.address && t.chain)

    if (tokenIdentifiers.length === 0) {
      return tokens
    }

    const marketDataMap = await batchQueryTokenMarkets(tokenIdentifiers, {
      currency: sortCurrency,
      concurrency: 10,
      continueOnError: true,
    })

    return [...tokens].sort((a, b) => {
      const marketA = marketDataMap.get(a.id)
      const marketB = marketDataMap.get(b.id)
      const priceA = marketA?.priceUSD ?? 0
      const priceB = marketB?.priceUSD ?? 0
      if (priceA !== priceB) {
        return priceB - priceA
      }
      const tvlA = marketA?.totalValueLockedUSD ?? 0
      const tvlB = marketB?.totalValueLockedUSD ?? 0
      return tvlB - tvlA
    })
  } catch (error) {
    getLogger().warn('tokenProjectTokensService: market sort failed, using original order', {
      ...context,
      currency: sortCurrency,
      error: error instanceof Error ? error.message : String(error),
    })
    return tokens
  }
}

function supportedMainnetChains(): Chain[] {
  return [...VALID_CHAINS].filter(
    (c) =>
      !c.includes('_SEPOLIA') &&
      !c.includes('_GOERLI') &&
      !c.includes('TESTNET') &&
      c !== 'UNKNOWN_CHAIN' &&
      c !== 'SOLANA',
  )
}

/**
 * Resolve which (chain, address) pairs to batch-query for a project.
 * Uses project index first; never blind-probes L2 for non-native tokens.
 */
export function resolveProjectTokenContracts(
  projectId: string,
  chain: Chain | undefined,
  validatedAddress: string | undefined,
  isNativeToken: boolean,
): Array<{ chain: Chain; address: string }> {
  const indexed = getTokensByProjectId(projectId)
  if (indexed.length > 0) {
    return indexed
  }

  if (isNativeToken) {
    const supported = supportedMainnetChains()
    const prioritized = HIGH_FREQUENCY_CHAINS.filter((c) => supported.includes(c)).slice(0, 8)
    return prioritized.map((c) => ({ chain: c, address: '' }))
  }

  if (chain && validatedAddress) {
    return [{ chain, address: validatedAddress }]
  }

  return []
}

function buildNestedEntryFromLocal(
  local: LocalTokenDataSource,
  chain: Chain,
  contractAddress: string,
  isNativeToken: boolean,
  fallbackAddress?: string,
): TokenProjectTokensList[number] | null {
  const addressTrim = contractAddress ?? ''
  const isNative =
    isNativeToken || AddressValidator.isChainOnlyForLookup(addressTrim) || addressTrim === ''
  const address = isNative
    ? (TokenStandard.Native as string)
    : local.address || contractAddress || fallbackAddress || ''
  if (!address || address.trim() === '') {
    return null
  }
  return {
    id: `${chain}:${address}`,
    chain,
    address,
    symbol: local.symbol ?? undefined,
    name: local.name ?? undefined,
    decimals: normalizeDecimals(local.decimals),
    ...(isNative ? { standard: TokenStandard.Native } : {}),
    __typename: GraphQLTypename.Token,
  } as TokenProjectTokensList[number]
}

async function tryResolveFromLocalData(
  contracts: Array<{ chain: Chain; address: string }>,
  isNativeToken: boolean,
  fallbackAddress?: string,
): Promise<{
  resolved: TokenProjectTokensList
  pending: Array<{ chain: Chain; address: string }>
}> {
  const resolved: TokenProjectTokensList = []
  const pending: Array<{ chain: Chain; address: string }> = []
  for (const c of contracts) {
    const lookupAddr = isNativeToken ? '' : c.address
    const local = getLocalTokenForLookup(c.chain, lookupAddr || undefined)
    const hasLabel =
      (local?.symbol && local.symbol.trim() !== '') || (local?.name && local.name.trim() !== '')
    const hasMarketSpot =
      typeof local?.market?.price?.value === 'number' &&
      isFinite(local.market.price.value) &&
      local.market.price.value > 0
    const hasDecimals = local?.decimals != null && !isNaN(Number(local.decimals))
    if (local && (hasLabel || hasMarketSpot || hasDecimals)) {
      const entry = buildNestedEntryFromLocal(
        local,
        c.chain,
        c.address,
        isNativeToken,
        fallbackAddress,
      )
      if (entry) {
        resolved.push(entry)
        continue
      }
    }
    pending.push(c)
  }
  return { resolved, pending }
}

/**
 * Build nested tokens from projectId index + local lookup (no network batch).
 * Exported for tokenProjects warmup.
 */
export function buildNestedTokensFromProjectIndex(projectId: string): TokenProjectTokensList {
  const indexed = getTokensByProjectId(projectId)
  if (indexed.length === 0) {
    return []
  }
  const resolved: TokenProjectTokensList = []
  for (const c of indexed) {
    const lookupAddr = c.address ?? ''
    const local = getLocalTokenForLookup(c.chain, lookupAddr || undefined)
    if (local) {
      const entry = buildNestedEntryFromLocal(local, c.chain, c.address, lookupAddr === '')
      if (entry) {
        resolved.push(entry)
        continue
      }
    }
    if (isValidTokenProjectNestedToken(c.chain, c.address, undefined)) {
      resolved.push({
        id: `${c.chain}:${c.address}`,
        chain: c.chain,
        address: c.address,
        decimals: 18,
        __typename: GraphQLTypename.Token,
      } as TokenProjectTokensList[number])
    }
  }
  return filterValidNestedProjectTokens(resolved)
}

function sortTokensByLocalMarket(tokens: TokenProjectTokensList): TokenProjectTokensList | null {
  if (tokens.length <= 1) {
    return tokens
  }
  const scored = tokens.map((token) => {
    const lookupAddr =
      token.address === TokenStandard.Native || token.address === 'NATIVE'
        ? ''
        : token.address || ''
    const local = getLocalTokenForLookup(token.chain, lookupAddr || undefined)
    const priceRaw = local?.market?.price?.value ?? local?.price
    const tvlRaw = local?.market?.totalValueLocked?.value
    const price = typeof priceRaw === 'number' && isFinite(priceRaw) ? priceRaw : 0
    const tvl = typeof tvlRaw === 'number' && isFinite(tvlRaw) ? tvlRaw : 0
    return { token, price, tvl }
  })
  if (scored.every((s) => s.price === 0 && s.tvl === 0)) {
    return null
  }
  return scored
    .sort((a, b) => {
      if (a.price !== b.price) {
        return b.price - a.price
      }
      return b.tvl - a.tvl
    })
    .map((s) => s.token)
}

async function tryResolveFromTokenEntityCache(
  pending: Array<{ chain: Chain; address: string }>,
  isNativeToken: boolean,
  fallbackAddress?: string,
): Promise<{
  resolved: TokenProjectTokensList
  stillPending: Array<{ chain: Chain; address: string }>
}> {
  const { getTypedCacheFromMemory } = await import('../utils/cache-types.js')
  const resolved: TokenProjectTokensList = []
  const stillPending: Array<{ chain: Chain; address: string }> = []

  for (const c of pending) {
    const addressForCache = isNativeToken ? '' : c.address
    if (addressForCache === '' && !isNativeToken) {
      stillPending.push(c)
      continue
    }
    const tokenCacheKey = CacheKeys.token({ chain: c.chain, address: addressForCache })
    const cached =
      getCached<ResolversParentTypes['Token'] | null>(tokenCacheKey) ??
      (getTypedCacheFromMemory('Token', tokenCacheKey) as ResolversParentTypes['Token'] | null)
    if (!cached) {
      stillPending.push(c)
      continue
    }
    const entry = await mapQueriedTokenToNestedEntry(
      cached,
      c.chain,
      c.address,
      isNativeToken,
      fallbackAddress,
    )
    if (entry) {
      resolved.push(entry)
    } else {
      stillPending.push(c)
    }
  }

  return { resolved, stillPending }
}

async function runTokenProjectTokensBatchQuery(
  stillPending: Array<{ chain: Chain; address: string }>,
  isNativeToken: boolean,
  cacheKey: string,
  projectId: string,
  context?: Record<string, unknown>,
): Promise<Array<ResolversParentTypes['Token'] | null>> {
  const { queryTokens } = await import('../services/tokensService.js')
  const contractInputs = stillPending.map((c) => ({
    chain: c.chain,
    address: isNativeToken ? '' : c.address,
  }))
  const tokenCacheTTL = getTTLByKeySync(cacheKey)
  return queryTokens(contractInputs, {
    enableCache: true,
    cacheTTL: tokenCacheTTL,
    batchSize: TOKEN_PROJECT_TOKENS_BATCH_SIZE,
    concurrency: TOKEN_PROJECT_TOKENS_BATCH_CONCURRENCY,
    useFullQuery: false,
    context: { projectId, ...context },
  })
}

async function mapBatchResultsToNestedTokens(
  results: Array<ResolversParentTypes['Token'] | null>,
  contractInputs: Array<{ chain: Chain; address: string }>,
  isNativeToken: boolean,
  fallbackAddress?: string,
): Promise<TokenProjectTokensList> {
  const mapped = (
    await Promise.all(
      contractInputs.map((input, index) =>
        mapQueriedTokenToNestedEntry(
          results[index],
          input.chain,
          input.address ?? '',
          isNativeToken,
          fallbackAddress,
        ),
      ),
    )
  ).filter((token): token is TokenProjectTokensList[number] => token !== null)
  return filterValidNestedProjectTokens(mapped)
}

const backgroundTokensBatchInflight = new Map<string, Promise<void>>()

function scheduleBackgroundTokenProjectTokensBatch(
  stillPending: Array<{ chain: Chain; address: string }>,
  resolvedSoFar: TokenProjectTokensList,
  projectId: string,
  cacheKey: string,
  isNativeToken: boolean,
  fallbackAddress: string | undefined,
  context?: Record<string, unknown>,
): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.JEST_WORKER_ID != null ||
    stillPending.length === 0
  ) {
    return
  }
  if (backgroundTokensBatchInflight.has(cacheKey)) {
    return
  }
  const task = (async () => {
    try {
      const results = await runTokenProjectTokensBatchQuery(
        stillPending,
        isNativeToken,
        cacheKey,
        projectId,
        context,
      )
      const contractInputs = stillPending.map((c) => ({
        chain: c.chain,
        address: isNativeToken ? '' : c.address,
      }))
      const mapped = await mapBatchResultsToNestedTokens(
        results,
        contractInputs,
        isNativeToken,
        fallbackAddress,
      )
      const merged = filterValidNestedProjectTokens([...resolvedSoFar, ...mapped])
      if (merged.length > resolvedSoFar.length) {
        setCached(cacheKey, merged, getTTLByKeySync(cacheKey))
        getLogger().debug('tokenProjectTokensService: background batch enriched tokens cache', {
          projectId,
          previousCount: resolvedSoFar.length,
          mergedCount: merged.length,
          ...context,
        })
      }
    } catch (error) {
      getLogger().debug('tokenProjectTokensService: background batch failed', {
        projectId,
        ...context,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })().finally(() => {
    backgroundTokensBatchInflight.delete(cacheKey)
  })
  backgroundTokensBatchInflight.set(cacheKey, task)
  void task
}

async function fetchTokensViaBatch(
  contracts: Array<{ chain: Chain; address: string }>,
  projectId: string,
  cacheKey: string,
  isNativeToken: boolean,
  fallbackAddress?: string,
  context?: Record<string, unknown>,
): Promise<TokenProjectTokensList> {
  if (contracts.length === 0) {
    return []
  }

  const { resolved: fromLocal, pending: rawPending } = await tryResolveFromLocalData(
    contracts,
    isNativeToken,
    fallbackAddress,
  )

  const pendingFiltered = filterContractsForBatchQuery(rawPending, isNativeToken)
  const skippedInvalid = rawPending.length - pendingFiltered.length
  if (skippedInvalid > 0) {
    getLogger().debug('tokenProjectTokensService: skipped invalid contracts before batch', {
      projectId,
      skippedInvalid,
      ...context,
    })
  }

  const { resolved: fromEntityCache, stillPending } = await tryResolveFromTokenEntityCache(
    pendingFiltered,
    isNativeToken,
    fallbackAddress,
  )
  const resolvedSoFar: TokenProjectTokensList = [...fromLocal, ...fromEntityCache]

  if (stillPending.length === 0) {
    return filterValidNestedProjectTokens(resolvedSoFar)
  }

  if (process.env.USE_LOCAL_ONLY === 'true') {
    return filterValidNestedProjectTokens(resolvedSoFar)
  }

  const contractInputs = stillPending.map((c) => ({
    chain: c.chain,
    address: isNativeToken ? '' : c.address,
  }))

  try {
    const queryPromise = runTokenProjectTokensBatchQuery(
      stillPending,
      isNativeToken,
      cacheKey,
      projectId,
      context,
    )

    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let partialId: ReturnType<typeof setTimeout> | undefined
    type QueryRaceResult =
      | { ok: true; results: Array<ResolversParentTypes['Token'] | null> }
      | { ok: true; partial: true }
      | Extract<BatchMultiChainTokenQueryResult, { success: false }>

    const timeoutPromise = new Promise<
      Extract<BatchMultiChainTokenQueryResult, { success: false }>
    >((resolve) => {
      timeoutId = setTimeout(
        () =>
          resolve({
            success: false,
            failureKind: 'BATCH_QUERY',
            message: `batch token query timed out after ${BATCH_FETCH_TIMEOUT_MS}ms`,
            chains: Array.from(new Set(stillPending.map((c) => c.chain))),
          }),
        BATCH_FETCH_TIMEOUT_MS,
      )
    })

    const partialPromise =
      resolvedSoFar.length > 0 && PARTIAL_RETURN_MS > 0
        ? new Promise<{ ok: true; partial: true }>((resolve) => {
            partialId = setTimeout(() => resolve({ ok: true, partial: true }), PARTIAL_RETURN_MS)
          })
        : null

    const raceResult = await Promise.race<QueryRaceResult>([
      queryPromise.then((results) => ({ ok: true as const, results })),
      timeoutPromise,
      ...(partialPromise ? [partialPromise] : []),
    ]).finally(() => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId)
      }
      if (partialId !== undefined) {
        clearTimeout(partialId)
      }
    })

    if ('partial' in raceResult && raceResult.partial === true) {
      getLogger().debug(
        'tokenProjectTokensService: returning partial tokens before batch completes',
        {
          projectId,
          partialCount: resolvedSoFar.length,
          pendingCount: stillPending.length,
          partialReturnMs: PARTIAL_RETURN_MS,
          ...context,
        },
      )
      scheduleBackgroundTokenProjectTokensBatch(
        stillPending,
        resolvedSoFar,
        projectId,
        cacheKey,
        isNativeToken,
        fallbackAddress,
        context,
      )
      return cacheAndReturnNestedTokens(resolvedSoFar, cacheKey)
    }

    if (!('ok' in raceResult) || raceResult.ok !== true || !('results' in raceResult)) {
      if ('success' in raceResult && raceResult.success === false) {
        logBatchFailure(raceResult, projectId, resolvedSoFar.length, context)
      }
      scheduleBackgroundTokenProjectTokensBatch(
        stillPending,
        resolvedSoFar,
        projectId,
        cacheKey,
        isNativeToken,
        fallbackAddress,
        context,
      )
      return cacheAndReturnNestedTokens(resolvedSoFar, cacheKey)
    }

    const { results } = raceResult

    const mapped = await mapBatchResultsToNestedTokens(
      results,
      contractInputs,
      isNativeToken,
      fallbackAddress,
    )

    const tokens = filterValidNestedProjectTokens([...resolvedSoFar, ...mapped])
    if (tokens.length === 0 && contractInputs.length > 0) {
      getLogger().debug(
        'tokenProjectTokensService: queryTokens returned no mappable nested tokens',
        {
          projectId,
          contractCount: contractInputs.length,
          ...context,
        },
      )
    }
    if (tokens.length > 0) {
      setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
    }
    return tokens
  } catch (error) {
    getLogger().warn(
      resolvedSoFar.length > 0
        ? 'tokenProjectTokensService: fetchTokensViaBatch failed, returning partial local/cache tokens'
        : 'tokenProjectTokensService: fetchTokensViaBatch failed, returning empty tokens',
      {
        projectId,
        partialCount: resolvedSoFar.length,
        ...context,
        error: error instanceof Error ? error.message : String(error),
      },
    )
    return cacheAndReturnNestedTokens(resolvedSoFar, cacheKey)
  }
}

async function tryUpstreamProjectTokens(
  chain: Chain,
  address: string,
): Promise<TokenProjectTokensList | null> {
  try {
    const { shouldForwardTokenProjectsToOfficialGateway, fetchTokenProjectsFromOfficialGateway } =
      await import('./upstreamTokenProjectsGateway.js')
    if (!shouldForwardTokenProjectsToOfficialGateway()) {
      return null
    }
    const projects = await fetchTokenProjectsFromOfficialGateway([{ chain, address }])
    const upstreamTokens = projects?.[0]?.tokens
    if (!upstreamTokens?.length) {
      return null
    }
    return filterValidNestedProjectTokens(upstreamTokens as TokenProjectTokensList)
  } catch (error) {
    getLogger().debug('tokenProjectTokensService: upstream project tokens failed', {
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

async function tryLocalProjectTokens(
  chain: Chain,
  address: string,
): Promise<TokenProjectTokensList | null> {
  try {
    const { getTokenProjectData } = await import('./tokenProjectService.js')
    const projectData = await getTokenProjectData(chain, address)
    if (!projectData?.tokens?.length) {
      return null
    }
    return filterValidNestedProjectTokens(projectData.tokens as TokenProjectTokensList)
  } catch (error) {
    getLogger().debug('tokenProjectTokensService: getTokenProjectData failed', {
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/** Fast path for TokenProject.tokens resolver — parent tokens, layer cache, or TokenProject cache. */
export async function tryResolveTokenProjectTokensFastPath(
  input: ResolveTokenProjectTokensInput,
): Promise<TokenProjectTokensList | null> {
  return resolveFromParentOrCache(input)
}

async function resolveFromParentOrCache(
  input: ResolveTokenProjectTokensInput,
): Promise<TokenProjectTokensList | null> {
  const { projectId, parentProject, context = {} } = input
  const cacheKey = CacheKeys.tokenProjectTokens({ projectId })

  const parentTokens = parentProject?.tokens ?? []
  if (parentTokens.length > 0) {
    const mapped = mapParentTokens(parentTokens)
    if (mapped.length > 0) {
      setCached(cacheKey, mapped, getTTLByKeySync(cacheKey))
      getLogger().debug('tokenProjectTokensService: from parent', {
        projectId,
        count: mapped.length,
        ...context,
      })
      return mapped
    }
    getLogger().debug(
      'tokenProjectTokensService: parent had tokens but none passed validation, returning []',
      {
        projectId,
        parentCount: parentTokens.length,
        ...context,
      },
    )
    return []
  }

  const cached = getCached<TokenProjectTokensList>(cacheKey)
  if (cached?.length) {
    getLogger().debug('tokenProjectTokensService: cache HIT', { projectId, ...context })
    return validateCachedTokens(cached, cacheKey, context)
  }

  try {
    const projectCacheKey = CacheKeys.tokenProject({ projectId })
    const cachedProject = getCached<ResolversParentTypes['TokenProject']>(projectCacheKey)
    if (cachedProject?.tokens?.length) {
      const extracted = mapParentTokens(cachedProject.tokens as TokenProjectTokensList)
      if (extracted.length > 0) {
        setCached(cacheKey, extracted, getTTLByKeySync(cacheKey))
        getLogger().debug('tokenProjectTokensService: from TokenProject cache', {
          projectId,
          count: extracted.length,
          ...context,
        })
        return extracted
      }
    }
  } catch {
    // non-critical — continue
  }

  const fromIndex = buildNestedTokensFromProjectIndex(projectId)
  if (fromIndex.length > 0) {
    const indexedContracts = getTokensByProjectId(projectId)
    const indexedComplete =
      indexedContracts.length === 0 || fromIndex.length >= indexedContracts.length
    if (indexedComplete || process.env.USE_LOCAL_ONLY === 'true') {
      setCached(cacheKey, fromIndex, getTTLByKeySync(cacheKey))
      getLogger().debug('tokenProjectTokensService: from project index (fast path)', {
        projectId,
        count: fromIndex.length,
        indexedComplete,
        ...context,
      })
      return fromIndex
    }
  }

  return null
}

async function resolveTokenProjectTokensFetch(
  input: ResolveTokenProjectTokensInput,
): Promise<TokenProjectTokensList> {
  const { projectId, parentProject, sortCurrency, context = {} } = input
  try {
    const cacheKey = CacheKeys.tokenProjectTokens({ projectId })

    const indexed = getTokensByProjectId(projectId)
    if (indexed.length > 0) {
      const fromIndex = buildNestedTokensFromProjectIndex(projectId)
      if (fromIndex.length > 0) {
        const indexedComplete = fromIndex.length >= indexed.length
        if (indexedComplete || process.env.USE_LOCAL_ONLY === 'true') {
          let tokens = fromIndex
          tokens = await sortTokensByMarket(tokens, sortCurrency, context)
          setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
          getLogger().debug('tokenProjectTokensService: from project index', {
            projectId,
            count: tokens.length,
            indexedComplete,
            ...context,
          })
          return tokens
        }
      }
    }

    const parentTokensForParse = parentProject?.tokens ?? []
    const parsed = parseProjectId(
      projectId,
      undefined,
      parentTokensForParse.map((token) => ({ chain: token.chain as Chain })),
    )

    if (!parsed) {
      getLogger().debug('tokenProjectTokensService: cannot parse projectId', {
        projectId,
        ...context,
      })
      return []
    }

    const { chain: parsedChain, address, isSimpleProjectId, chainStr: rawChainStr } = parsed
    const chainStr = parsedChain || rawChainStr

    if (isSimpleProjectId) {
      const indexed = getTokensByProjectId(projectId)
      if (indexed.length === 0) {
        getLogger().debug('tokenProjectTokensService: simple projectId with no index entries', {
          projectId,
          ...context,
        })
        return []
      }
      let tokens = await fetchTokensViaBatch(
        indexed,
        projectId,
        cacheKey,
        false,
        undefined,
        context,
      )
      tokens = await sortTokensByMarket(tokens, sortCurrency, context)
      if (tokens.length > 0) {
        setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
      }
      return tokens
    }

    if (!chainStr) {
      return []
    }

    let chain: Chain
    try {
      chain = validateChain(chainStr as Chain, 'chain')
    } catch {
      const chainId = parseInt(rawChainStr || chainStr || '', 10)
      const mappedChain = !isNaN(chainId) ? getChainFromChainId(chainId) : null
      if (!mappedChain) {
        return []
      }
      chain = mappedChain
    }

    const addressTrimmed = address?.trim() ?? ''
    const isEmptyAddress = addressTrimmed === ''

    let validatedAddress: string | undefined
    if (isEmptyAddress) {
      validatedAddress = ''
    } else {
      try {
        validatedAddress = await AddressValidator.validateForChain(addressTrimmed, chain, 'address')
      } catch {
        validatedAddress = AddressValidator.sanitize(addressTrimmed) || undefined
      }
      if (!validatedAddress) {
        return []
      }
    }

    const currencyForNative = currencyFromChainAndAddress(chain, validatedAddress || undefined)
    const isNativeToken =
      isEmptyAddress || (currencyForNative !== null && isNativeCurrency(currencyForNative))

    const localTokens = await tryLocalProjectTokens(chain, validatedAddress)
    if (localTokens?.length) {
      const sorted = await sortTokensByMarket(localTokens, sortCurrency, context)
      setCached(cacheKey, sorted, getTTLByKeySync(cacheKey))
      return sorted
    }

    const upstreamTokens = await tryUpstreamProjectTokens(chain, validatedAddress)
    if (upstreamTokens?.length) {
      const sorted = await sortTokensByMarket(upstreamTokens, sortCurrency, context)
      setCached(cacheKey, sorted, getTTLByKeySync(cacheKey))
      return sorted
    }

    const contracts = resolveProjectTokenContracts(
      projectId,
      chain,
      validatedAddress,
      isNativeToken,
    )
    if (contracts.length === 0) {
      const indexed = getTokensByProjectId(projectId)
      if (indexed.length > 0) {
        let tokens = await fetchTokensViaBatch(
          indexed,
          projectId,
          cacheKey,
          isNativeToken,
          validatedAddress,
          context,
        )
        tokens = await sortTokensByMarket(tokens, sortCurrency, context)
        if (tokens.length > 0) {
          setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
        }
        return tokens
      }
      return []
    }

    let tokens = await fetchTokensViaBatch(
      contracts,
      projectId,
      cacheKey,
      isNativeToken,
      validatedAddress,
      context,
    )
    tokens = await sortTokensByMarket(tokens, sortCurrency, context)
    if (tokens.length > 0) {
      setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
    }
    return tokens
  } catch (error) {
    getLogger().warn('tokenProjectTokensService: resolve fetch failed, returning empty tokens', {
      projectId,
      ...context,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return []
  }
}

/**
 * Resolve TokenProject.tokens for a project id (production-aligned, inflight-coalesced).
 */
function getInflightMap(
  input: ResolveTokenProjectTokensInput,
): Map<string, Promise<TokenProjectTokensList>> {
  return input.requestInflight ?? projectTokensInflightForTests
}

export async function resolveTokenProjectTokens(
  input: ResolveTokenProjectTokensInput,
): Promise<TokenProjectTokensList> {
  const fromCache = await resolveFromParentOrCache(input)
  if (fromCache !== null) {
    return fromCache
  }

  const key = input.projectId
  const inflightMap = getInflightMap(input)
  const inflight = inflightMap.get(key)
  if (inflight) {
    getLogger().debug('tokenProjectTokensService: inflight coalesce', { projectId: key })
    return inflight
  }

  const promise = resolveTokenProjectTokensFetch(input).finally(() => {
    inflightMap.delete(key)
  })
  inflightMap.set(key, promise)
  return promise
}

/** Test-only: reset inflight map between Jest cases. */
export function resetTokenProjectTokensInflightForTests(): void {
  projectTokensInflightForTests.clear()
}
