/**
 * Block Service
 *
 * Service for fetching blockchain block information (block number and timestamp)
 * with caching and error handling.
 */

import { getLogger } from '../../utils/logger.js'
import { getRpcProviderByChainId } from '../../utils/rpc.js'
import { getChainId } from '../client.js'
import type { Chain } from '../../types/chain.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { getTTLByKeySync, msToSeconds } from '../utils/CacheTTL.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
/**
 * Block information result
 */
export interface BlockInfo {
  blockNumber: number
  blockTimestamp: number // Unix timestamp in seconds
}

/**
 * Cache TTL for block information (5 seconds)from now
 * Block information changes frequently, so we use a short cache from now
 */
const BLOCK_INFO_CACHE_TTL_MS = getCurrentTimestamp() + msToSeconds(5000)

/**
 * Timeout for RPC calls (3 seconds)from now
 */
const RPC_TIMEOUT_MS = getCurrentTimestamp() + msToSeconds(3000)

/**
 * Create a timeout promise
 */
function createTimeoutPromise(timeoutMs: number, message: string): { promise: Promise<never>; cleanup: () => void } {
  let timeoutId: NodeJS.Timeout | null = null

  const promise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(message))
    }, timeoutMs)
  })

  const cleanup = () => {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
  }

  return { promise, cleanup }
}

/**
 * Fetch block information from RPC provider
 */
async function fetchBlockInfoFromRpc(chainId: number): Promise<BlockInfo | null> {
  let timeoutCleanup: (() => void) | null = null

  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      // RPC URL not configured, return null gracefully
      getLogger().debug('blockService: RPC provider not available, cannot fetch block info', {
        chainId,
      })
      return null
    }

    // Set up timeout
    const { promise: timeoutPromise, cleanup } = createTimeoutPromise(RPC_TIMEOUT_MS - getCurrentTimestamp(), 'Block info request timeout')
    timeoutCleanup = cleanup

    // Fetch block number and block info in parallel
    const blockNumberPromise = provider.getBlockNumber()
    const blockInfoPromise = Promise.race([blockNumberPromise, timeoutPromise]).then(async (blockNumber) => {
      const block = await Promise.race([
        provider.getBlock(blockNumber),
        timeoutPromise,
      ])
      return block
    })

    const [blockNumber, block] = await Promise.race([
      Promise.all([blockNumberPromise, blockInfoPromise]),
      timeoutPromise,
    ])

    // Cleanup timeout
    cleanup()

    if (!block) {
      getLogger().warn(`BlockService: Failed to get block info for chainId ${chainId}`)
      return null
    }

    // Convert timestamp to seconds (block.timestamp is already in seconds for most providers)
    const blockTimestamp = typeof block.timestamp === 'number' ? block.timestamp : parseInt(String(block.timestamp), 10)

    return {
      blockNumber,
      blockTimestamp,
    }
  } catch (error) {
    // Cleanup timeout
    if (timeoutCleanup) {
      timeoutCleanup()
    }

    // Log error but don't throw - return null to allow fallback
    if (error instanceof Error && error.message.includes('timeout')) {
      getLogger().warn(`BlockService: Timeout fetching block info for chainId ${chainId}`)
    } else {
      getLogger().error(`BlockService: Error fetching block info for chainId ${chainId}`, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}

/**
 * Get current block information for a chain
 *
 * @param chain - Chain enum
 * @returns BlockInfo with blockNumber and blockTimestamp, or null if unavailable
 */
export async function getCurrentBlockInfo(chain: Chain): Promise<BlockInfo | null> {
  const chainId = getChainId(chain)
  const cacheKey = CacheKeys.blockInfo(chainId)

  // Check cache first
  const cached = getCached<BlockInfo>(cacheKey)
  if (cached) {
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`BlockService: Cache HIT for chainId ${chainId}`)
    }
    return cached
  }

  // Fetch from RPC
  const blockInfo = await fetchBlockInfoFromRpc(chainId)

  if (blockInfo) {
    // Cache the result
    const cacheTTL = getTTLByKeySync(cacheKey) || msToSeconds(BLOCK_INFO_CACHE_TTL_MS)
    setCached(cacheKey, blockInfo, cacheTTL)
    return blockInfo
  }

  // If RPC failed, return cached data if available (even if stale)
  if (cached) {
    getLogger().debug(`BlockService: RPC failed, using stale cache for chainId ${chainId}`)
    return cached
  }

  return null
}

/**
 * Get block number for a chain
 *
 * @param chain - Chain enum
 * @returns Block number or null if unavailable
 */
export async function getCurrentBlockNumber(chain: Chain): Promise<number | null> {
  const blockInfo = await getCurrentBlockInfo(chain)
  return blockInfo?.blockNumber ?? null
}

/**
 * Get block timestamp for a chain
 *
 * @param chain - Chain enum
 * @returns Block timestamp (Unix timestamp in seconds) or null if unavailable
 */
export async function getCurrentBlockTimestamp(chain: Chain): Promise<number | null> {
  const blockInfo = await getCurrentBlockInfo(chain)
  return blockInfo?.blockTimestamp ?? null
}

