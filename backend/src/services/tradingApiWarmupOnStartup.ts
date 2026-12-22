/**
 * Swap-critical backend warmup that runs even when SKIP_CACHE_WARMUP=true (Playwright, minimal dev).
 * Avoids 60–120s first POST /v1/quote and slow token picker without full GraphQL ExploreStats warmup.
 *
 * E2E closed-loop order (after AlphaRouter / graphPool):
 * 1. check_approval → 2. create_swap+simulate → 3. URA Limit market mid (`/api/quote` LIMIT_ORDER) →
 * 4. Anvil connect Multicall/ENS re-prime
 *
 * Step 3 calls `generateUnifiedRoutingQuote` with **post-ingress** native `DEFAULT_NATIVE_ADDRESS`
 * (`0xeeee…`, same as `index` apiQuote after FE `'ETH'`). Failures from step 3+ must propagate —
 * do not soft-catch here (callers must not treat E2E Limit warmup failure as non-critical).
 */
import {
  warmupCriticalQuotePriceCaches,
  warmupSwappableTokensCache,
} from '../graphql/utils/cacheWarmup.js'
import { warmupLocalTokensCacheOnStartup } from '../graphql/services/localDataService.js'
import { getLogger } from '../utils/logger.js'
import { getCurrentTimestamp } from './time-helpers/index.js'
import { warmupAlphaRouterOnStartup } from './quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { warmupE2eApprovalOnChainReads } from '../routes/tradingApi/services/approvalWarmupOnStartup.js'
import { warmupE2eCreateSwapSimulate } from '../routes/tradingApi/services/swapSimulateWarmupOnStartup.js'
import { warmupE2eLimitMarketPriceQuote, warmupTierCLimitMarketPriceOnStartup } from '../routes/tradingApi/services/limitMarketPriceWarmupOnStartup.js'
import { warmupSwapQuoteOnStartup } from '../routes/tradingApi/services/swapQuoteWarmupOnStartup.js'
import {
  scheduleE2eAnvilConnectRpcRefresh,
  warmupE2eAnvilConnectRpcReads,
} from '../routes/tradingApi/services/anvilConnectRpcWarmupOnStartup.js'
import {
  DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS,
  warmupGraphPoolCache,
} from './quoteService.multihop.js'
import { Chain } from '../types/chain.js'
import { warmupTokenInfoFromRpcFile } from './tokenInfoFromRpcLoader.js'
import { isLocalAnvilForkExclusiveQuoteMode } from './config/quoteDataSourceConfig.js'

const DEFAULT_SWAP_WARMUP_CHAINS: Chain[] = [Chain.Ethereum]
const MAINNET_GRAPH_POOL_CHAIN_ID = 1

/** Diary 20260809-131607: 5m graphPool TTL expired mid Limit run → /api/quote BUILD ~8s. */
const DEFAULT_GRAPH_POOL_REFRESH_MS = 10 * 60 * 1000

let graphPoolRefreshTimer: ReturnType<typeof setInterval> | undefined

function parseSwapWarmupChainIdsFromEnv(): number[] | null {
  const raw = process.env.SWAP_WARMUP_CHAIN_IDS?.trim()
  if (!raw) {
    return null
  }
  const ids = raw
    .split(/[,\s]+/)
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n) && n > 0)
  return ids.length > 0 ? ids : null
}

function parseGraphPoolWarmupChainIdsFromEnv(): number[] | null {
  const raw = process.env.GRAPH_POOL_WARMUP_CHAIN_IDS?.trim()
  if (!raw) {
    return null
  }
  const ids = raw
    .split(/[,\s]+/)
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n) && n > 0)
  return ids.length > 0 ? ids : null
}

function isPlaywrightOrE2e(): boolean {
  return process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true'
}

/** Dev-friendly default: mainnet only; E2E / explicit env keeps full hot-chain list. */
function resolveFullGraphPoolWarmupChainIds(): readonly number[] {
  const fromEnv = parseGraphPoolWarmupChainIdsFromEnv()
  if (fromEnv) {
    return fromEnv
  }
  if (process.env.NODE_ENV === 'development' && !isPlaywrightOrE2e()) {
    return [MAINNET_GRAPH_POOL_CHAIN_ID]
  }
  return DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS
}

function resolveGraphPoolRefreshChainIds(): readonly number[] {
  return resolveFullGraphPoolWarmupChainIds()
}

function resolveGraphPoolRefreshMs(): number {
  const raw = Number.parseInt(process.env.GRAPH_POOL_CACHE_REFRESH_MS ?? '', 10)
  if (Number.isFinite(raw) && raw > 0) {
    return raw
  }
  return DEFAULT_GRAPH_POOL_REFRESH_MS
}

/**
 * Keep graphPoolCache warm across long Playwright warm-stack diaries without request-path BUILD.
 * Timer is unref'd so it does not block process exit; cancelled via clearGraphPoolCacheRefreshForTests.
 */
function shouldScheduleGraphPoolCacheRefresh(): boolean {
  if (isPlaywrightOrE2e()) {
    return true
  }
  if (process.env.GRAPH_POOL_CACHE_REFRESH_MS === '0') {
    return false
  }
  if (process.env.LOCAL_DATA_TIER?.trim().toUpperCase() === 'C') {
    return true
  }
  if (process.env.SWAP_GRAPH_POOL_REFRESH === 'true') {
    return true
  }
  // Dev (non-Anvil): keep mainnet graph warm across TTL expiry without request-path BUILD.
  if (
    process.env.NODE_ENV === 'development' &&
    !isLocalAnvilForkExclusiveQuoteMode()
  ) {
    return true
  }
  return false
}

function scheduleGraphPoolCacheRefresh(): void {
  if (!shouldScheduleGraphPoolCacheRefresh()) {
    return
  }
  if (graphPoolRefreshTimer !== undefined) {
    return
  }
  const intervalMs = resolveGraphPoolRefreshMs()
  graphPoolRefreshTimer = setInterval(() => {
    void warmupGraphPoolCache(resolveGraphPoolRefreshChainIds()).catch((error) => {
      getLogger().warn('tradingApiWarmup: periodic graph pool refresh failed (non-critical)', {
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }, intervalMs)
  graphPoolRefreshTimer.unref?.()
  getLogger().info('tradingApiWarmup: scheduled graph pool cache refresh', { intervalMs })
}

/** Test helper — clear periodic refresh timer. */
export function clearGraphPoolCacheRefreshForTests(): void {
  if (graphPoolRefreshTimer !== undefined) {
    clearInterval(graphPoolRefreshTimer)
    graphPoolRefreshTimer = undefined
  }
}

/** Always warm mainnet multihop graph — even when DISABLE_SWAP_WARMUP skips AlphaRouter. */
export async function warmupMainnetGraphPoolOnStartup(): Promise<void> {
  const startMs = getCurrentTimestamp()
  try {
    await warmupGraphPoolCache([MAINNET_GRAPH_POOL_CHAIN_ID])
    getLogger().info('tradingApiWarmup: mainnet graph pool warmup finished', {
      chainId: MAINNET_GRAPH_POOL_CHAIN_ID,
      durationMs: getCurrentTimestamp() - startMs,
    })
  } catch (error) {
    getLogger().warn('tradingApiWarmup: mainnet graph pool warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Lightweight Trading API + SOR warmup (independent of GraphQL cacheWarmup).
 */
export async function warmupTradingApiOnStartup(): Promise<void> {
  // Always parse tokenInfoFromRpc.json before first quote/getTokenInfo — even when the rest of
  // swap warmup is disabled. Lazy load on the request path blocks the event loop (~1MB JSON).
  const { tokenCount: tokenInfoFromRpcCount } = warmupTokenInfoFromRpcFile()

  // Mainnet graphPool BUILD is ~300–1600ms on cold cache — always preload before first swap quote.
  await warmupMainnetGraphPoolOnStartup()
  scheduleGraphPoolCacheRefresh()

  if (process.env.DISABLE_SWAP_WARMUP === 'true') {
    getLogger().info('DISABLE_SWAP_WARMUP=true: skipping Trading API / AlphaRouter startup warmup', {
      tokenInfoFromRpcCount,
    })
    return
  }

  const startMs = getCurrentTimestamp()
  const chainIds = parseSwapWarmupChainIdsFromEnv() ?? [1]

  warmupLocalTokensCacheOnStartup()

  await warmupCriticalQuotePriceCaches()

  await warmupAlphaRouterOnStartup(chainIds)

  try {
    await warmupGraphPoolCache(resolveFullGraphPoolWarmupChainIds())
  } catch (error) {
    getLogger().warn('tradingApiWarmup: graph pool cache warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await warmupSwapQuoteOnStartup()
  } catch (error) {
    getLogger().warn('tradingApiWarmup: swap quote warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await warmupTierCLimitMarketPriceOnStartup()
  } catch (error) {
    getLogger().warn('tradingApiWarmup: tier-C limit market-price warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await warmupSwappableTokensCache({
      chains: DEFAULT_SWAP_WARMUP_CHAINS,
    })
  } catch (error) {
    getLogger().warn('tradingApiWarmup: swappable_tokens warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  await warmupE2eApprovalOnChainReads()
  await warmupE2eCreateSwapSimulate()
  // Limit tab: same path as FE useMarketPriceAndFee EXACT_INPUT → POST /api/quote LIMIT_ORDER.
  // Propagates on failure (no try/catch) so E2E cannot listen “ready” with a cold Limit mid.
  await warmupE2eLimitMarketPriceQuote()
  // After approval/simulate/limit (which touch Anvil / pools), re-prime connect Multicall/ENS so the
  // first browser /api/rpc eth_call does not cold-miss fork→Alchemy under ANVIL fetch timeout.
  await warmupE2eAnvilConnectRpcReads()
  scheduleE2eAnvilConnectRpcRefresh()

  getLogger().info('tradingApiWarmup: startup warmup finished', {
    chainIds,
    tokenInfoFromRpcCount,
    durationMs: getCurrentTimestamp() - startMs,
  })
}
