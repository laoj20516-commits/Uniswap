/**
 * NFT Service
 *
 * Fetches NFT collection data and market information.
 * Priority: (1) local localNfts.json (2) Reservoir API when local is empty.
 * Env: RESERVOIR_API_KEY (optional, for higher rate limits)
 */

import { getLogger } from '../../utils/logger.js'
import { shouldScheduleModuleCleanup } from '../../utils/shouldScheduleModuleCleanup.js'
import { ResolverDeadlineError, withResolverDeadline } from '../utils/resolverDeadline.js'
import { getLocalNftCollections } from './localDataService.js'
import { readTokenMarketUpstreamEnv } from './tokenMarketUpstreamEnv.js'
// Import types from frontend generated types for consistency
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { Chain, Chain as ChainEnum } from '../../types/chain.js'
import type { NFTCollectionDataSourceStructure } from '../../types/dataSource.types.js'
import { Currency, HistoryDuration } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync, msToSeconds } from '../utils/CacheTTL.js'
import { getNftFloorPricePercentChange } from './nftFloorPriceService.js'

/** Normalize raw currency string from local data to schema Currency enum. */
function normalizeNftCurrency(raw: string | null | undefined): Currency {
  if (raw == null || typeof raw !== 'string') {
    return Currency.Eth
  }
  const u = raw.trim().toUpperCase()
  if (u === 'ETH') {
    return Currency.Eth
  }
  if (u === 'USD') {
    return Currency.Usd
  }
  if (u === 'MATIC') {
    return Currency.Matic
  }
  return Currency.Eth
}

/** Parse collectionId to chain + address (format "CHAIN:ADDRESS" or "ADDRESS"). */
function parseCollectionId(collectionId: string): { chain: Chain; address: string } {
  const parts = collectionId.split(':')
  if (parts.length === 2) {
    return { chain: parts[0] as Chain, address: parts[1] }
  }
  return { chain: Chain.Ethereum, address: collectionId }
}

// Cache configuration
const NFT_CACHE_TTL = msToSeconds(
  getTTLByKeySync(CacheKeys.nftCollections({ chain: ChainEnum.Ethereum })),
) // 30 minutes (NFT data changes less frequently)
const nftCache = new Map<
  string,
  { data: ResolversParentTypes['NftCollection']; timestamp: number }
>()

/**
 * Extended NftCollection type with pre-computed volume value for sorting
 */
export type NftCollectionWithVolume = ResolversParentTypes['NftCollection'] & {
  /** Pre-computed volume value for sorting (internal field, not exposed in GraphQL schema) */
  totalVolumeValue?: number
}

/**
 * Convert NFTCollectionDataSource to NftCollection resolver type
 */

function convertToNftCollection(
  dataSource: NFTCollectionDataSourceStructure,
  chain: Chain,
): NftCollectionWithVolume {
  // Extract and validate totalVolume for sorting purposes
  let totalVolumeValue: number | undefined = undefined
  if (dataSource.totalVolume?.value !== undefined && dataSource.totalVolume.value !== null) {
    const rawValue = dataSource.totalVolume.value
    const value = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue || 0))

    // Validate value is a valid number
    if (!isNaN(value) && isFinite(value) && value >= 0) {
      totalVolumeValue = value
    } else {
      getLogger().debug('NFT: Invalid totalVolume.value (NaN/Infinity/negative), skipping', {
        collectionId: dataSource.id,
        originalValue: rawValue,
      })
    }
  }

  return {
    id: dataSource.id || `${chain}:${dataSource.address || ''}`,
    collectionId: dataSource.id || dataSource.address || '',
    name: dataSource.name || undefined,
    description: dataSource.description || undefined,
    imageUrl: dataSource.imageUrl || undefined,
    image: dataSource.imageUrl
      ? {
          id: `${dataSource.id || dataSource.address}_image`,
          url: dataSource.imageUrl,
        }
      : undefined,
    nftContracts: dataSource.address
      ? [
          {
            id: `${chain}:${dataSource.address}`,
            chain,
            address: dataSource.address,
          },
        ]
      : [],
    floorPrice: dataSource.floorPrice
      ? (() => {
          // ✅ 验证 floorPrice.value，确保不是 NaN/Infinity
          const rawValue = dataSource.floorPrice.value || 0
          const value = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue || 0))

          // 如果值是 NaN 或 Infinity，返回 undefined
          if (isNaN(value) || !isFinite(value) || value < 0) {
            getLogger().warn(
              'NFT: Invalid floorPrice.value (NaN/Infinity/negative), filtering out',
              {
                collectionId: dataSource.id,
                originalValue: rawValue,
              },
            )
            return undefined
          }

          return {
            id: `floor_price_${dataSource.id}_${
              dataSource.floorPrice.currency
            }_${getCurrentTimestamp()}`,
            timestamp: getCurrentTimestamp(),
            value, // Now guaranteed to be a valid number
            currency: (dataSource.floorPrice.currency as Currency) || Currency.Eth,
          }
        })()
      : undefined,
    totalSupply: dataSource.totalSupply || undefined,
    owners: dataSource.owners || undefined,
    // Pre-computed volume value for sorting (internal field, not exposed in GraphQL schema)
    totalVolumeValue,
  } as ResolversParentTypes['NftCollection'] & { totalVolumeValue?: number }
}

/**
 * Get NFT collections for a specific chain
 * Falls back to local data source when external APIs are unavailable
 */
export async function getNftCollections(
  chain: Chain,
  filter?: { addresses?: string[]; nameQuery?: string },
  after?: string,
  first?: number,
): Promise<{
  pageInfo: {
    hasPreviousPage: boolean
    hasNextPage: boolean
    startCursor: string | null
    endCursor: string | null
  }
  edges: Array<{
    cursor: string
    node: ResolversParentTypes['NftCollection']
  }>
}> {
  try {
    const limit = first ?? 20
    const localCollections = getLocalNftCollections(chain)

    // Use local data if available
    if (localCollections.length > 0) {
      const convertedCollections = localCollections.map((ds) => convertToNftCollection(ds, chain))
      let filteredCollections = convertedCollections

      if (filter?.addresses && filter.addresses.length > 0) {
        const lowerAddresses = filter.addresses.map((addr) => addr.toLowerCase())
        filteredCollections = filteredCollections.filter((collection) => {
          const collectionId = collection.collectionId?.toLowerCase() || ''
          const collectionAddress = collection.nftContracts?.[0]?.address?.toLowerCase() || ''
          return lowerAddresses.includes(collectionId) || lowerAddresses.includes(collectionAddress)
        })
      }

      if (filter?.nameQuery) {
        const nameQueryLower = filter.nameQuery.toLowerCase()
        filteredCollections = filteredCollections.filter((collection) => {
          const name = collection.name?.toLowerCase() || ''
          return name.includes(nameQueryLower)
        })
      }

      const startIndex = after ? parseInt(after, 10) : 0
      const endIndex = startIndex + limit
      const paginatedCollections = filteredCollections.slice(startIndex, endIndex)
      const hasNextPage = endIndex < filteredCollections.length
      const hasPreviousPage = startIndex > 0

      return {
        pageInfo: {
          hasPreviousPage,
          hasNextPage,
          startCursor: hasPreviousPage ? String(Math.max(0, startIndex - limit)) : null,
          endCursor: hasNextPage ? String(endIndex) : null,
        },
        edges: paginatedCollections.map((collection, index) => ({
          cursor: String(startIndex + index),
          node: collection,
        })),
      }
    }

    // Fall back to Reservoir API when local is empty (bounded by resolver SLA)
    const { fetchReservoirCollections } = await import('./nftExternalApiService.js')
    const { resolverSlaMs } = readTokenMarketUpstreamEnv()
    let reservoirResult: Awaited<ReturnType<typeof fetchReservoirCollections>>
    try {
      reservoirResult = await withResolverDeadline(
        `nftCollections.reservoir:${chain}`,
        resolverSlaMs,
        () =>
          fetchReservoirCollections(chain, {
            limit: Math.min(limit, 100),
            continuation: after && /^[a-zA-Z0-9_-]+$/.test(after) ? after : undefined,
            addresses: filter?.addresses,
            nameQuery: filter?.nameQuery,
          }),
      )
    } catch (e) {
      if (e instanceof ResolverDeadlineError) {
        getLogger().debug('NFT: Reservoir fetch skipped (resolver SLA exceeded)', { chain, limit })
        return {
          pageInfo: {
            hasPreviousPage: false,
            hasNextPage: false,
            startCursor: null,
            endCursor: null,
          },
          edges: [],
        }
      }
      throw e
    }

    const collections = reservoirResult.collections
    if (collections.length === 0) {
      return {
        pageInfo: {
          hasPreviousPage: false,
          hasNextPage: false,
          startCursor: null,
          endCursor: null,
        },
        edges: [],
      }
    }

    const convertedCollections = collections.map((ds) => convertToNftCollection(ds, chain))
    const hasNextPage = !!reservoirResult.continuation

    getLogger().debug('NFT: Fetched collections from Reservoir API', {
      chain,
      count: collections.length,
      hasNextPage,
    })

    return {
      pageInfo: {
        hasPreviousPage: !!after,
        hasNextPage,
        startCursor: after ?? null,
        endCursor: reservoirResult.continuation ?? null,
      },
      edges: convertedCollections.map((c, i) => {
        const isLast = i === convertedCollections.length - 1
        const cursor =
          isLast && reservoirResult.continuation
            ? reservoirResult.continuation
            : c.collectionId ?? c.id ?? String(i)
        return { cursor, node: c }
      }),
    }
  } catch (error) {
    getLogger().error('NFT: Error fetching NFT collections:', error)
    return {
      pageInfo: {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: null,
        endCursor: null,
      },
      edges: [],
    }
  }
}

/**
 * Get NFT collection market data
 * Falls back to local data source when external APIs are unavailable
 */
export async function getNftCollectionMarket(
  collectionId: string,
  currencies: Currency[],
): Promise<
  Array<{
    id: string
    nftContracts: Array<ResolversParentTypes['NftContract']>
    floorPrice: ResolversParentTypes['TimestampedAmount'] | null
    owners: number | null
    totalVolume: ResolversParentTypes['TimestampedAmount'] | null
    volume: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
    volumePercentChange: (
      duration: HistoryDuration,
    ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
    floorPricePercentChange: (
      duration: HistoryDuration,
    ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
    sales: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
    listings: ResolversParentTypes['TimestampedAmount'] | null
    percentUniqueOwners: ResolversParentTypes['TimestampedAmount'] | null
    percentListed: ResolversParentTypes['TimestampedAmount'] | null
  }>
> {
  try {
    const { chain, address } = parseCollectionId(collectionId)

    const { getLocalNftCollection } = await import('./localDataService.js')
    const localCollection: NFTCollectionDataSourceStructure | null = getLocalNftCollection(
      chain,
      address,
    )

    if (!localCollection) {
      getLogger().debug('NFT: Collection not found in local data source', {
        collectionId,
        chain,
        address,
      })
      return []
    }

    // Transform local collection data to market data format
    const now = getCurrentTimestamp()
    const floorPriceValue = localCollection.floorPrice?.value ?? 0
    const floorPriceCurrency = normalizeNftCurrency(localCollection.floorPrice?.currency)

    // Build nftContracts from local collection data (address from collection or nftContracts or id)
    const collectionAddress =
      localCollection.address ||
      (localCollection as { nftContracts?: Array<{ address?: string }> }).nftContracts?.[0]
        ?.address ||
      (typeof localCollection.id === 'string' && localCollection.id.startsWith('0x')
        ? localCollection.id
        : null)
    const nftContracts: Array<ResolversParentTypes['NftContract']> = []
    if (collectionAddress) {
      nftContracts.push({
        id: `${chain}:${collectionAddress}`,
        chain,
        address: collectionAddress,
      } as ResolversParentTypes['NftContract'])
    }

    // One market per requested currency: use local floor price when currency matches, or convert USD<->ETH
    const markets: Array<{
      id: string
      nftContracts: Array<ResolversParentTypes['NftContract']>
      floorPrice: ResolversParentTypes['TimestampedAmount'] | null
      owners: number | null
      totalVolume: ResolversParentTypes['TimestampedAmount'] | null
      volume: (
        duration: HistoryDuration,
      ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
      volumePercentChange: (
        duration: HistoryDuration,
      ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
      floorPricePercentChange: (
        duration: HistoryDuration,
      ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
      sales: (
        duration: HistoryDuration,
      ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
      listings: ResolversParentTypes['TimestampedAmount'] | null
      percentUniqueOwners: ResolversParentTypes['TimestampedAmount'] | null
      percentListed: ResolversParentTypes['TimestampedAmount'] | null
    }> = []

    if (floorPriceValue <= 0 || !currencies.length) {
      getLogger().debug('NFT: No floor price or no currencies requested', {
        collectionId,
        chain,
        address,
      })
      return []
    }

    const { getRateToUsd } = await import('./currencyService.js')
    const rateCache: Partial<Record<Currency, number>> = {}
    const getRate = async (c: Currency): Promise<number | null> => {
      if (rateCache[c] != null && rateCache[c]! > 0) {
        return rateCache[c]!
      }
      const r = await getRateToUsd(c)
      if (r != null && r > 0) {
        rateCache[c] = r
      }
      return r
    }

    for (const requestedCurrency of currencies) {
      let fpValue: number
      let fpCurrency: Currency
      if (requestedCurrency === floorPriceCurrency) {
        fpValue = floorPriceValue
        fpCurrency = requestedCurrency
      } else {
        const rateRequested = await getRate(requestedCurrency)
        const rateFloor = await getRate(floorPriceCurrency)
        if (rateRequested == null || rateRequested <= 0 || rateFloor == null || rateFloor <= 0) {
          continue
        }
        fpValue = (floorPriceValue * rateFloor) / rateRequested
        fpCurrency = requestedCurrency
      }

      const floorPrice: ResolversParentTypes['TimestampedAmount'] = {
        id: `floor_price_${localCollection.id || collectionId}_${fpCurrency}_${now}`,
        timestamp: now,
        value: fpValue,
        currency: fpCurrency,
      }

      markets.push({
        id: `${localCollection.id || collectionId}_${fpCurrency}`,
        nftContracts,
        floorPrice,
        owners: localCollection.owners || null,
        totalVolume: localCollection.totalVolume
          ? ({
              id: `total_volume_${localCollection.id || collectionId}_${
                localCollection.totalVolume.currency
              }_${now}`,
              timestamp: now,
              value: localCollection.totalVolume.value || 0,
              currency: normalizeNftCurrency(localCollection.totalVolume.currency) as Currency,
            } as ResolversParentTypes['TimestampedAmount'])
          : null,
        volume: async (duration: HistoryDuration) =>
          getNftCollectionVolume(collectionId, duration, requestedCurrency),
        volumePercentChange: async () =>
          Promise.resolve<ResolversParentTypes['TimestampedAmount'] | null>(null),
        floorPricePercentChange: async (duration: HistoryDuration) => {
          const result = await getNftFloorPricePercentChange(
            chain as Chain,
            address,
            duration,
            fpCurrency,
            localCollection,
          )
          if (!result) {
            return null
          }
          const ts = Math.floor(getCurrentTimestamp() / 1000)
          return {
            id: `floor_price_pct_${localCollection.id || collectionId}_${duration}_${ts}`,
            timestamp: result.timestamp ?? ts,
            value: result.value,
            currency: result.currency,
          } as ResolversParentTypes['TimestampedAmount']
        },
        sales: async () => Promise.resolve<ResolversParentTypes['TimestampedAmount'] | null>(null),
        listings: null,
        percentUniqueOwners: null,
        percentListed: null,
      })
    }

    getLogger().debug('NFT: Fetched collection market data from local data source', {
      collectionId,
      chain,
      address,
      requestedCurrencies: currencies.join(','),
      marketCount: markets.length,
    })

    return markets
  } catch (error) {
    getLogger().error('NFT: Error fetching NFT collection market data:', error)
    return []
  }
}

/**
 * Get NFT collection floor price
 * Falls back to local data source when external APIs are unavailable
 */
export async function getNftCollectionFloorPrice(
  collectionId: string,
  currency: Currency = Currency.Usd,
): Promise<{ timestamp: number; value: number; currency: Currency } | null> {
  try {
    const { chain, address } = parseCollectionId(collectionId)

    const { getLocalNftCollection } = await import('./localDataService.js')
    const localCollection: NFTCollectionDataSourceStructure | null = getLocalNftCollection(
      chain,
      address,
    )

    if (!localCollection) {
      getLogger().debug('NFT: Collection not found in local data source for floor price', {
        collectionId,
        chain,
        address,
      })
      return null
    }

    // Extract floor price from local data
    const floorPrice = localCollection.floorPrice
    if (!floorPrice || floorPrice.value === null || floorPrice.value === undefined) {
      getLogger().debug('NFT: No floor price available in local data', {
        collectionId,
        chain,
        address,
      })
      return null
    }

    const floorPriceCurrency = normalizeNftCurrency(floorPrice.currency)
    let value: number = floorPrice.value
    let outCurrency: Currency = floorPriceCurrency

    if (currency !== floorPriceCurrency) {
      const { getRateToUsd } = await import('./currencyService.js')
      const rateRequested = await getRateToUsd(currency)
      const rateFloor = await getRateToUsd(floorPriceCurrency)
      if (rateRequested == null || rateRequested <= 0 || rateFloor == null || rateFloor <= 0) {
        getLogger().debug('NFT: Cannot convert floor price (rate not available)', {
          collectionId,
          requestedCurrency: currency,
          availableCurrency: floorPriceCurrency,
        })
        return null
      }
      value = (floorPrice.value * rateFloor) / rateRequested
      outCurrency = currency
    }

    const now = getCurrentTimestamp()
    getLogger().debug('NFT: Fetched floor price from local data source', {
      collectionId,
      chain,
      address,
      value,
      currency: outCurrency,
    })

    return {
      timestamp: now,
      value,
      currency: outCurrency,
    }
  } catch (error) {
    getLogger().error('NFT: Error fetching NFT collection floor price:', error)
    return null
  }
}

/**
 * Map GraphQL HistoryDuration to Reservoir volume key
 */
function durationToReservoirVolumeKey(
  duration: HistoryDuration,
): '1day' | '7day' | '30day' | 'all' {
  switch (duration) {
    case 'DAY':
      return '1day'
    case 'WEEK':
      return '7day'
    case 'MONTH':
      return '30day'
    case 'YEAR':
    case 'MAX':
      return 'all'
    case 'FIVE_MINUTE':
    case 'HOUR':
    default:
      return '1day'
  }
}

/**
 * Get NFT collection volume for a specific duration
 * Uses local totalVolume when available (for Max/Year), otherwise Reservoir API
 */
export async function getNftCollectionVolume(
  collectionId: string,
  duration: HistoryDuration,
  currency: Currency = Currency.Usd,
): Promise<ResolversParentTypes['TimestampedAmount'] | null> {
  try {
    const { chain, address } = parseCollectionId(collectionId)
    const now = getCurrentTimestamp()

    const { getLocalNftCollection } = await import('./localDataService.js')
    const localCollection = getLocalNftCollection(chain, address)

    if (localCollection?.totalVolume != null && (duration === 'MAX' || duration === 'YEAR')) {
      const rawValue = localCollection.totalVolume.value
      const value = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue ?? 0))
      if (!isNaN(value) && isFinite(value) && value >= 0) {
        const outCurrency =
          currency === Currency.Usd
            ? Currency.Usd
            : normalizeNftCurrency(localCollection.totalVolume?.currency)
        if (currency !== Currency.Usd && outCurrency !== currency) {
          const { getRateToUsd } = await import('./currencyService.js')
          const rateReq = await getRateToUsd(currency)
          const rateUsd = await getRateToUsd(outCurrency)
          if (rateReq != null && rateReq > 0 && rateUsd != null && rateUsd > 0) {
            const converted = (value * rateUsd) / rateReq
            return {
              id: `volume_${collectionId}_${duration}_${currency}_${now}`,
              timestamp: now,
              value: converted,
              currency,
            } as ResolversParentTypes['TimestampedAmount']
          }
        }
        return {
          id: `volume_${collectionId}_${duration}_${outCurrency}_${now}`,
          timestamp: now,
          value,
          currency: (outCurrency as Currency) ?? Currency.Usd,
        } as ResolversParentTypes['TimestampedAmount']
      }
    }

    const { fetchReservoirCollectionVolume } = await import('./nftExternalApiService.js')
    const durationKey = durationToReservoirVolumeKey(duration)
    const reservoir = await fetchReservoirCollectionVolume(chain, address, durationKey)
    if (reservoir == null) {
      getLogger().debug('NFT: No volume from Reservoir for collection', {
        collectionId,
        duration,
        chain,
        address,
      })
      return null
    }

    let value = reservoir.value
    let outCurrency: Currency = Currency.Usd
    if (currency !== Currency.Usd && reservoir.currency.toUpperCase() === 'USD') {
      const { getRateToUsd } = await import('./currencyService.js')
      const rateReq = await getRateToUsd(currency)
      if (rateReq != null && rateReq > 0) {
        value = reservoir.value / rateReq
      }
      outCurrency = currency
    }

    return {
      id: `volume_${collectionId}_${duration}_${outCurrency}_${now}`,
      timestamp: now,
      value,
      currency: outCurrency,
    } as ResolversParentTypes['TimestampedAmount']
  } catch (error) {
    getLogger().error('NFT: Error fetching NFT collection volume:', error)
    return null
  }
}

/**
 * Clear expired cache entries
 */
export function cleanupNftCache(): void {
  const now = getCurrentTimestamp()
  for (const [key, value] of nftCache.entries()) {
    if (now - value.timestamp > NFT_CACHE_TTL) {
      nftCache.delete(key)
    }
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeNftCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../utils/CacheCleanupManager.js'
    )

    // 注册 NFT 清理策略
    // TTL: 30分钟（NFT_COLLECTIONS），前端轮询: 1-5分钟
    // 清理间隔: 10分钟（TTL的1/3，NFT数据变化频率中等）
    cacheCleanupManager.registerStrategy('nftCollection', {
      interval: getRecommendedCleanupInterval('NFT_COLLECTIONS', {
        // NFT Collections 使用独立的 TTL 配置（30分钟）
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询
      }),
      cleanupFn: cleanupNftCache,
      description: 'NFT Collections 缓存清理（10分钟间隔，TTL=30分钟，前端轮询1分钟）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；Jest 内不调度
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeNftCleanup()
  }, 2000)
}
