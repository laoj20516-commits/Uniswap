/**
 * TokenProject.tokens layer-cache prefetch (aligned with cacheWarmup.warmupTokenProjectTokensCache).
 * Used at Explore / TokenRankings entry points so GraphQL TokenProject.tokens hits warm cache.
 */

import { getChainId } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import { GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../utils/CacheTTL.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { AddressValidator } from '../utils/validation.js'
import { getTokensByProjectId } from './localDataService.js'
import { buildNestedTokensFromProjectIndex } from './tokenProjectTokensService.js'

export type TokenProjectTokensList = ResolversParentTypes['TokenProject']['tokens']

/** Simple project ids warmed at startup and Explore/TokenRankings entry (matches cacheWarmup). */
export const POPULAR_EXPLORE_PROJECT_IDS = [
  'eth',
  'btc',
  'matic',
  'usdc',
  'usdt',
  'dai',
  'weth',
] as const

export type PopularExploreProjectId = (typeof POPULAR_EXPLORE_PROJECT_IDS)[number]

export type TokenProjectTokensPrefetchSource = {
  projectId?: string | null
  project?: { id?: string | null } | null
  localToken?: { project?: { id?: string | null } | null } | null
}

function normalizeProjectId(projectId: string): string {
  return projectId.trim().toLowerCase()
}

function isPrefetchDisabled(): boolean {
  return process.env.TOKEN_PROJECT_TOKENS_PREFETCH_ENABLED === 'false'
}

/**
 * Collect unique project ids for TokenProject.tokens prefetch from ranking / explore rows.
 */
export function collectProjectIdsForPrefetch(
  sources: readonly TokenProjectTokensPrefetchSource[],
  options?: { includePopularDefaults?: boolean },
): string[] {
  const ids = new Set<string>()
  if (options?.includePopularDefaults !== false) {
    for (const id of POPULAR_EXPLORE_PROJECT_IDS) {
      ids.add(id)
    }
  }
  for (const source of sources) {
    const candidates = [source.projectId, source.project?.id, source.localToken?.project?.id]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        ids.add(normalizeProjectId(candidate))
      }
    }
  }
  return [...ids]
}

async function mapBatchResultsToNestedTokens(
  batchOutcome: Awaited<
    ReturnType<
      typeof import('../utils/batchQuery.js').batchQueryTokensByChainsAndAddressesMultiChain
    >
  >,
): Promise<TokenProjectTokensList> {
  if (!batchOutcome.success || batchOutcome.data.length === 0) {
    return []
  }
  const { getTypedCacheFromMemory } = await import('../utils/cache-types.js')
  return batchOutcome.data.flatMap(({ chain, contracts }) =>
    contracts
      .map((contract) => {
        if (!chain) {
          return null
        }
        const addressForCache = contract.address ?? ''
        const tokenCacheKey = CacheKeys.token({ chain, address: addressForCache })
        const cachedToken =
          getCached<ResolversParentTypes['Token']>(tokenCacheKey) ??
          (getTypedCacheFromMemory('Token', tokenCacheKey) as
            | ResolversParentTypes['Token']
            | undefined)
        if (!cachedToken) {
          return null
        }
        const isNative = AddressValidator.isChainOnlyForLookup(addressForCache)
        const address = isNative
          ? (TokenStandard.Native as string)
          : cachedToken.address || contract.address
        let decimals = cachedToken.decimals
        if (
          decimals == null ||
          (typeof decimals === 'number' && (isNaN(decimals) || decimals < 0 || decimals > 255))
        ) {
          decimals = 18
        }
        if (typeof decimals !== 'number') {
          decimals = 18
        }
        return {
          id: cachedToken.id || `${chain}:${address}`,
          chain,
          address,
          symbol: cachedToken.symbol ?? undefined,
          name: cachedToken.name ?? undefined,
          decimals: Math.floor(decimals),
          __typename: GraphQLTypename.Token,
        } as TokenProjectTokensList[number]
      })
      .filter((token): token is TokenProjectTokensList[number] => token != null),
  )
}

/**
 * Warm TokenProject.tokens layer cache for the given project ids (index-first, batch fallback).
 */
export async function prefetchTokenProjectTokensForProjectIds(
  projectIds: readonly string[],
): Promise<number> {
  if (isPrefetchDisabled() || projectIds.length === 0) {
    return 0
  }

  const { batchQueryTokensByChainsAndAddressesMultiChain } = await import('../utils/batchQuery.js')
  let warmed = 0

  for (const rawId of projectIds) {
    if (!rawId?.trim()) {
      continue
    }
    const projectId = normalizeProjectId(rawId)
    const cacheKey = CacheKeys.tokenProjectTokens({ projectId })
    if (getCached<TokenProjectTokensList>(cacheKey)?.length) {
      continue
    }

    const fromIndex = buildNestedTokensFromProjectIndex(projectId)
    const indexedContracts = getTokensByProjectId(projectId)
    const indexedComplete =
      indexedContracts.length === 0 || fromIndex.length >= indexedContracts.length

    if (fromIndex.length > 0 && (indexedComplete || process.env.USE_LOCAL_ONLY === 'true')) {
      setCached(cacheKey, fromIndex, getTTLByKeySync(cacheKey))
      warmed++
      continue
    }

    if (indexedContracts.length === 0) {
      continue
    }

    const chains = Array.from(new Set(indexedContracts.map((r) => r.chain)))
    const tokenAddresses = indexedContracts.reduce<
      Record<number, Array<{ chain: Chain; address: string }>>
    >((acc, req) => {
      const cid = getChainId(req.chain)
      if (!acc[cid]) {
        acc[cid] = []
      }
      acc[cid]!.push({ chain: req.chain, address: req.address })
      return acc
    }, {})

    const batchOutcome = await batchQueryTokensByChainsAndAddressesMultiChain(
      chains,
      tokenAddresses as Record<number, import('../../types/graphql.js').IContract[]>,
      {
        batchSize: 50,
        concurrency: 5,
        enableCache: true,
        cacheTTL: getTTLByKeySync(cacheKey),
        useFullQuery: false,
      },
    )

    const tokens = await mapBatchResultsToNestedTokens(batchOutcome)
    if (tokens.length > 0) {
      setCached(cacheKey, tokens, getTTLByKeySync(cacheKey))
      warmed++
    }
  }

  if (warmed > 0) {
    getLogger().debug('tokenProjectTokensPrefetch: warmed TokenProject.tokens cache', {
      warmed,
      requested: projectIds.length,
    })
  }

  return warmed
}

let scheduledPrefetchInflight: Promise<void> | null = null
const pendingProjectIds = new Set<string>()

/** Test-only reset for Jest isolation. */
export function resetTokenProjectTokensPrefetchSchedulerForTests(): void {
  pendingProjectIds.clear()
  scheduledPrefetchInflight = null
}

/**
 * Non-blocking prefetch scheduler (coalesces ids until the current flush completes).
 */
export function scheduleTokenProjectTokensPrefetch(projectIds: readonly string[]): void {
  if (isPrefetchDisabled()) {
    return
  }
  for (const id of projectIds) {
    if (typeof id === 'string' && id.trim()) {
      pendingProjectIds.add(normalizeProjectId(id))
    }
  }
  if (pendingProjectIds.size === 0 || scheduledPrefetchInflight) {
    return
  }
  scheduledPrefetchInflight = (async () => {
    const ids = [...pendingProjectIds]
    pendingProjectIds.clear()
    await prefetchTokenProjectTokensForProjectIds(ids)
  })()
    .catch((error) => {
      getLogger().debug('tokenProjectTokensPrefetch: scheduled prefetch failed (non-critical)', {
        error: error instanceof Error ? error.message : String(error),
      })
    })
    .finally(() => {
      scheduledPrefetchInflight = null
      if (pendingProjectIds.size > 0) {
        scheduleTokenProjectTokensPrefetch([])
      }
    })
}

/** Startup warmup entry — same as POPULAR_EXPLORE_PROJECT_IDS batch prefetch. */
export async function warmupPopularTokenProjectTokensCache(): Promise<void> {
  try {
    await prefetchTokenProjectTokensForProjectIds(POPULAR_EXPLORE_PROJECT_IDS)
  } catch (error) {
    getLogger().debug('tokenProjectTokensPrefetch: warmupPopularTokenProjectTokensCache failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
