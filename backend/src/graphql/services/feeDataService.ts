/**
 * FeeData Service
 *
 * Fetches token fee data from local data source and external API
 * Implements hybrid strategy: prioritize local data, fallback to external API
 */

import { config } from '../../config/env.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
// Import types from frontend generated types for consistency
import type { Chain } from '../../types/chain.js'
// Import enums as values (not types) so they can be used at runtime
import { GraphQLTypename } from '../../types/graphql.js'
import { asValidatedGraphQLFeeData } from '../utils/feeDataGraphQL.js'
// Import data source types from dataSource.types.ts
// These include: data source structures, fee data types, etc.
// This ensures consistency with frontend requests and local data sources
import type { FeeData } from '../../types/dataSource.types.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { safeParseFloat } from '../utils/cleanup.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { isValidAddress } from '../utils/validation.js'
import { isSolanaChain } from './chainService.js'
import { getE2eTokenFeeFixture } from './e2eTokenFeeFixtures.js'

// ✅ 使用全局缓存系统，与 TokenResolver.feeData 共享缓存
// 不再使用独立的 Map 缓存，避免缓存键不匹配问题

// External API configuration
const EXTERNAL_API_TIMEOUT = 5000 // 5 seconds timeout for external API calls

function isFeeDataExternalApiEnabled(): boolean {
  if (config.feeData.externalApiEnabled === false) {
    return false
  }
  if (process.env.FEEDATA_EXTERNAL_API_ENABLED === 'false') {
    return false
  }
  return true
}

/** 本地/外部均无数据时的兜底：0 bps + 非可疑布尔值（与「无 fee 字段」不同，避免前端/日志长期 no data） */
export function createBenignDefaultFeeData(): FeeData {
  return {
    sellFeeBps: '0',
    buyFeeBps: '0',
    feeTakenOnTransfer: false,
    externalTransferFailed: false,
    sellReverted: false,
    __typename: GraphQLTypename.FeeData,
  }
}

/**
 * Format feeBps for display (simplified version for logging)
 * Converts basis points to percentage string (e.g., "100" -> "1.00%")
 * This is a simplified version that doesn't require GraphQLContext
 */
function formatFeeBpsForLogging(feeBps: string | undefined): string | undefined {
  if (!feeBps) {
    return undefined
  }

  const numValue = safeParseFloat(feeBps)
  if (numValue === null) {
    return undefined
  }

  // Validate range: basis points should be between 0 and 10000 (0% to 100%)
  if (numValue < 0 || numValue > 10000) {
    return undefined
  }

  // Convert basis points to percentage (divide by 100)
  const percentage = numValue / 100

  // Format to 2 decimal places with % sign
  return `${percentage.toFixed(2)}%`
}

/**
 * 外部 FeeData：经 feeDataExternalAdapter（模式 + JSON 归一化），支持直连简单 GET 或自建 BFF（POST）。
 */
async function fetchFeeDataFromExternalAPI(
  chain: Chain,
  tokenAddress: string,
): Promise<FeeData | null> {
  if (!isFeeDataExternalApiEnabled()) {
    getLogger().debug(`FeeData: External API disabled, skipping for ${chain}:${tokenAddress}`)
    return null
  }

  const { fetchFeeDataViaExternalAdapter, resolveFeeDataExternalMode } = await import(
    './feeDataExternalAdapter.js'
  )
  const chainId = getChainId(chain)
  const apiUrl =
    typeof config.feeData.externalApiUrl === 'string' ? config.feeData.externalApiUrl.trim() : ''
  const adapterUrl = config.feeData.adapterUrl ?? ''
  if (!apiUrl && !adapterUrl) {
    getLogger().debug(
      `FeeData: External API URL not configured, skipping for ${chain}:${tokenAddress}`,
    )
    return null
  }

  const mode = resolveFeeDataExternalMode(config.feeData.externalMode, adapterUrl)
  const apiKey =
    typeof config.feeData.externalApiKey === 'string' && config.feeData.externalApiKey.length > 0
      ? config.feeData.externalApiKey
      : undefined
  const adapterApiKey = config.feeData.adapterApiKey

  return fetchFeeDataViaExternalAdapter(chain, tokenAddress, chainId, {
    enabled: true,
    externalApiUrl: apiUrl,
    adapterUrl,
    apiKey,
    adapterApiKey,
    mode,
    timeoutMs: config.feeData.externalTimeoutMs ?? EXTERNAL_API_TIMEOUT,
  })
}

/**
 * Fetch FeeData from local data source (localFeeData.json)
 * This serves as a fallback when external API and subgraph are unavailable
 */
async function fetchFeeDataFromLocalData(
  chain: Chain,
  tokenAddress: string,
): Promise<FeeData | null> {
  try {
    const { getLocalFeeData } = await import('./localDataService.js')
    const localFeeData = getLocalFeeData(chain, tokenAddress)

    if (!localFeeData) {
      // ✅ 仅在详细日志模式输出，减少日志噪音
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `FeeData: No fee data found in local data source for ${chain}:${tokenAddress}`,
        )
      }
      return null
    }

    // Map local FeeData to our FeeData type from dataSource.types.ts
    // Validate numeric values to prevent NaN/Infinity
    // Return type matches dataSource.types.ts: string | null | undefined
    const validateFeeBps = (
      value: number | string | null | undefined,
    ): string | null | undefined => {
      if (value === null || value === undefined) {
        return value === null ? null : undefined
      }
      const numValue = safeParseFloat(value)
      if (numValue === null) {
        getLogger().debug(
          `FeeData: Invalid feeBps value from local data (NaN/Infinity), skipping: ${value}`,
        )
        return null
      }
      return String(numValue)
    }

    // Map to FeeData type from dataSource.types.ts
    // This ensures complete compatibility with frontend requests and local data sources
    const mappedFeeData: FeeData = {
      sellFeeBps: validateFeeBps(localFeeData.sellFeeBps),
      buyFeeBps: validateFeeBps(localFeeData.buyFeeBps),
      feeTakenOnTransfer: localFeeData.feeTakenOnTransfer ?? null,
      externalTransferFailed: localFeeData.externalTransferFailed ?? null,
      sellReverted: localFeeData.sellReverted ?? null,
      __typename: GraphQLTypename.FeeData,
    }

    // Validate that we have at least one meaningful field
    // ✅ 注意：布尔字段使用 ?? null，所以 undefined 会被转换为 null
    // 因此需要检查 null 而不是 undefined
    if (
      (mappedFeeData.sellFeeBps === undefined ||
        mappedFeeData.sellFeeBps === null ||
        mappedFeeData.sellFeeBps === '') &&
      (mappedFeeData.buyFeeBps === undefined ||
        mappedFeeData.buyFeeBps === null ||
        mappedFeeData.buyFeeBps === '') &&
      (mappedFeeData.feeTakenOnTransfer === null ||
        mappedFeeData.feeTakenOnTransfer === undefined) &&
      (mappedFeeData.externalTransferFailed === null ||
        mappedFeeData.externalTransferFailed === undefined) &&
      (mappedFeeData.sellReverted === null || mappedFeeData.sellReverted === undefined)
    ) {
      // ✅ 仅在详细日志模式输出，减少日志噪音
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `FeeData: Fee data exists in local source but all fields are undefined/empty for ${chain}:${tokenAddress}`,
        )
      }
      return null
    }

    // Log formatted fee values for better readability
    const sellFeeFormatted = formatFeeBpsForLogging(mappedFeeData.sellFeeBps ?? undefined)
    const buyFeeFormatted = formatFeeBpsForLogging(mappedFeeData.buyFeeBps ?? undefined)

    getLogger().debug(
      `FeeData: Successfully fetched fee data from local data source for ${chain}:${tokenAddress}`,
      {
        sellFeeBps: mappedFeeData.sellFeeBps,
        sellFeePercentage: sellFeeFormatted,
        buyFeeBps: mappedFeeData.buyFeeBps,
        buyFeePercentage: buyFeeFormatted,
        feeTakenOnTransfer: mappedFeeData.feeTakenOnTransfer,
        externalTransferFailed: mappedFeeData.externalTransferFailed,
        sellReverted: mappedFeeData.sellReverted,
      },
    )

    return mappedFeeData
  } catch (error) {
    getLogger().debug(
      `FeeData: Error fetching fee data from local data source for ${chain}:${tokenAddress}`,
      {
        error: error instanceof Error ? error.message : String(error),
      },
    )
    return null
  }
}

/**
 * Get token FeeData with caching and hybrid strategy
 * Implements hybrid strategy:
 * 1. Priority: Fetch from local data source (fastest, no network calls)
 * 2. Fallback: If local data not found, fetch from external API (e.g., Blockaid)
 * 3. If both fail, return null (subgraph fallback disabled)
 */
export async function getTokenFeeData(chain: Chain, tokenAddress: string): Promise<FeeData | null> {
  if (tokenAddress != null && typeof tokenAddress !== 'string') {
    getLogger().warn('FeeData: Invalid tokenAddress type', { tokenAddress, chain })
    return null
  }

  // 与整条数据流一致：原生/空/占位符 → ''，非原生按链规范化（Solana 保留原始大小写，EVM 小写）
  const trimmed = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  const currency = trimmed === '' ? null : currencyFromChainAndAddress(chain, trimmed)
  const addressForKey =
    trimmed === '' ||
    trimmed.toUpperCase() === 'NATIVE' ||
    (currency !== null && isNativeCurrency(currency))
      ? ''
      : isSolanaChain(chain)
      ? trimmed
      : trimmed.toLowerCase()

  // 非空时做格式校验（支持 EVM 0x 与 Solana base58，原生 '' 不要求 0x）
  if (addressForKey !== '' && !isValidAddress(addressForKey, chain)) {
    getLogger().warn('FeeData: Invalid token address format', {
      tokenAddress: addressForKey,
      chain,
    })
    return null
  }

  const e2eFixture = getE2eTokenFeeFixture(getChainId(chain), addressForKey)
  if (e2eFixture) {
    return e2eFixture
  }

  // ✅ 使用全局缓存系统（与 TokenResolver.feeData 共享）
  const { getCached } = await import('../utils/graphQLcache.js')
  const feeDataCacheKey = CacheKeys.tokenFeeData({ chain, address: addressForKey })

  const cached = getCached<FeeData | null>(feeDataCacheKey)
  if (cached !== null && cached !== undefined) {
    getLogger().debug(`FeeData: Cache HIT for ${feeDataCacheKey}`, {
      hasData: !!cached,
    })
    return asValidatedGraphQLFeeData(cached) as FeeData | null
  }

  try {
    // Step 1: Try to fetch from local data source first (priority - fastest, no network calls)
    let feeData: FeeData | null = null
    let source: 'external' | 'subgraph' | 'local' = 'local'

    getLogger().debug(`FeeData: Starting hybrid fetch for ${feeDataCacheKey}`)

    // ✅ 优化：并行查询本地数据和外部 API（提高性能）
    // 本地数据源最快，外部 API 有超时保护，可以并行执行
    const [localDataResult, externalApiResult] = await Promise.allSettled([
      fetchFeeDataFromLocalData(chain, addressForKey),
      // 外部 API 使用超时保护（原生 '' 不请求外部）
      addressForKey === ''
        ? Promise.resolve(null)
        : Promise.race([
            fetchFeeDataFromExternalAPI(chain, addressForKey),
            new Promise<null>((resolve) =>
              setTimeout(
                () => resolve(null),
                config.feeData.externalTimeoutMs ?? EXTERNAL_API_TIMEOUT,
              ),
            ),
          ]),
    ])

    // 优先级 1: 本地数据源（最快，无网络调用）
    if (localDataResult.status === 'fulfilled' && localDataResult.value) {
      feeData = localDataResult.value
      source = 'local'
      getLogger().debug(
        `FeeData: Successfully fetched from local data source for ${feeDataCacheKey}`,
      )
    } else if (externalApiResult.status === 'fulfilled' && externalApiResult.value) {
      // 优先级 2: 外部 API
      feeData = externalApiResult.value
      source = 'external'
      getLogger().debug(`FeeData: Successfully fetched from external API for ${feeDataCacheKey}`)
    } else {
      // ✅ 不再从 subgraph 获取数据（根据用户要求）
      // ✅ 仅在详细日志模式输出，减少日志噪音
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `FeeData: No fee data available from local data or external API for ${feeDataCacheKey}`,
          {
            note: 'Subgraph fallback disabled. Only using local data and external API.',
          },
        )
      }
      if (config.feeData.missingUseBenignDefault) {
        feeData = createBenignDefaultFeeData()
        getLogger().debug(
          `FeeData: Using benign default (0 bps) for ${feeDataCacheKey} (FEEDATA_MISSING_USE_BENIGN_DEFAULT)`,
        )
      } else {
        feeData = null
      }
    }

    // ✅ 使用全局缓存系统（与 TokenResolver.feeData 共享）
    const { setCached } = await import('../utils/graphQLcache.js')
    const { getTTLByKeySync } = await import('../utils/CacheTTL.js')

    const cacheTTL = getTTLByKeySync(feeDataCacheKey)

    // Cache the result (even if null, to avoid repeated failed queries)
    // 注意：只缓存有效的 feeData，null 不缓存（让 TokenResolver 处理负缓存）
    if (feeData) {
      const validatedForCache = asValidatedGraphQLFeeData(feeData)
      setCached(feeDataCacheKey, validatedForCache ?? feeData, cacheTTL)
    }

    getLogger().debug(`FeeData: Fetched and cached data for ${feeDataCacheKey}`, {
      hasData: !!feeData,
      source,
      cacheKey: feeDataCacheKey,
    })

    return feeData
  } catch (error) {
    getLogger().error(`FeeData: Error fetching fee data for ${chain}:${addressForKey}:`, error)

    // ✅ 不缓存 null 结果，让 TokenResolver 处理负缓存策略
    // 这样可以避免缓存键不匹配导致的性能问题

    return null
  }
}

// ✅ 不再需要独立的清理函数，使用全局缓存系统的清理机制
// 全局缓存系统会自动处理过期清理
