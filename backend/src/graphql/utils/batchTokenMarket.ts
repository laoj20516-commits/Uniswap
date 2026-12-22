/**
 * Batch Token Market Query Utility
 *
 * 专门为 Token.market(currency: Currency): TokenMarket（schema 989-1002）做批量查询：
 * 通过 tokenMarketService.getTokenMarketData 批量获取多个 token 的 market 数据，
 * 用于排序等场景；返回简化的 DTO（BatchTokenMarketResult），非完整 GraphQL TokenMarket 类型。
 */

import { getLogger } from '../../utils/logger.js'
import type { Chain } from '../../types/chain.js'
import type { Currency, HistoryDuration } from '../../types/graphql.js'
import { Currency as CurrencyEnum } from '../../types/graphql.js'
import { getTokenMarketData } from '../services/tokenMarketService.js'
import { safeParseFloat } from './cleanup.js'

/**
 * 批量查询单条结果的 DTO（用于排序等），非 schema TokenMarket 类型
 * 完整 TokenMarket 由 tokenMarketService.getTokenMarketData 返回
 */
export interface BatchTokenMarketResult {
  tokenId: string
  chain: Chain
  address: string
  totalValueLockedUSD?: number | null
  volumeUSD?: number | null
  priceUSD?: number | null
  priceChange24h?: number | null
  volume24h?: number | null
  context?: Record<string, unknown>
}

/**
 * Options for batch token market queries
 */
export interface BatchTokenMarketOptions {
  /** 批处理大小（每批处理的 token 数量） */
  batchSize?: number
  /** 并发数（同时执行的批次数量） */
  concurrency?: number
  /** Currency for market data (defaults to USD) */
  currency?: Currency
  /** Continue on error (defaults to true) */
  continueOnError?: boolean
  /** Request context (optional, for logging and debugging) */
  context?: Record<string, unknown>
}

const DEFAULT_OPTIONS: Required<Omit<BatchTokenMarketOptions, 'currency' | 'context'>> & { currency: Currency; context: Record<string, unknown> } = {
  batchSize: 50,
  concurrency: 5,
  currency: CurrencyEnum.Usd,
  continueOnError: true,
  context: {},
}

/**
 * Batch query Token.market resolver for multiple tokens
 *
 * This function efficiently queries market data for multiple tokens in parallel,
 * respecting concurrency limits and error handling.
 *
 * @param tokens - Array of token identifiers (chain + address)
 * @param options - Batch query options
 * @returns Map of token ID to market data
 *
 * @example
 * ```typescript
 * const marketData = await batchQueryTokenMarkets([
 *   { chain: 'ETHEREUM', address: '0x...' },
 *   { chain: 'POLYGON', address: '0x...' },
 * ], { concurrency: 5 })
 * ```
 */
export async function batchQueryTokenMarkets(
  tokens: Array<{ chain: Chain; address: string; id?: string }>,
  options: BatchTokenMarketOptions = {}
): Promise<Map<string, BatchTokenMarketResult>> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const results = new Map<string, BatchTokenMarketResult>()

  if (tokens.length === 0) {
    return results
  }

  // ✅ 批量查询 Token Markets（实现批处理和并发控制）
  // Batch query Token Markets (implement batch processing and concurrency control)
  // 1. 将 tokens 分成多个批次（batchSize）
  const batches: Array<Array<{ chain: Chain; address: string; id?: string }>> = []
  for (let i = 0; i < tokens.length; i += opts.batchSize) {
    batches.push(tokens.slice(i, i + opts.batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || tokens.length > 10) {
    getLogger().debug('batchQueryTokenMarkets: Processing queries with batching and concurrency control', {
      ...opts.context,
      totalTokens: tokens.length,
      batchSize: opts.batchSize,
      concurrency: opts.concurrency,
      totalBatches: batches.length,
    })
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  for (let i = 0; i < batches.length; i += opts.concurrency) {
    const concurrentBatches = batches.slice(i, i + opts.concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      const batchResults = await Promise.allSettled(
        batch.map(async (token) => {
          const tokenId = token.id || `${token.chain}:${token.address}`

          try {
            const marketData = await getTokenMarketData(token.chain, token.address, opts.currency)

            const totalValueLockedUSD = marketData.totalValueLocked?.value != null
              ? safeParseFloat(marketData.totalValueLocked.value)
              : undefined
            const priceUSD = marketData.price?.value != null
              ? safeParseFloat(marketData.price.value)
              : undefined
            const volumeUSD: number | undefined = undefined

            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              totalValueLockedUSD,
              priceUSD,
              volumeUSD,
              context: opts.context,
            } satisfies BatchTokenMarketResult
          } catch (error) {
            if (!opts.continueOnError) {
              throw error
            }
            getLogger().debug('batchQueryTokenMarkets: Failed to fetch market data', {
              tokenId,
              chain: token.chain,
              address: token.address,
              error: error instanceof Error ? error.message : String(error),
            })
            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              totalValueLockedUSD: undefined,
              priceUSD: undefined,
              volumeUSD: undefined,
              context: opts.context,
            } satisfies BatchTokenMarketResult
          }
        })
      )

      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        }
        const token = batch[index]
        const tokenId = token.id || `${token.chain}:${token.address}`
        return {
          tokenId,
          chain: token.chain,
          address: token.address,
          totalValueLockedUSD: undefined,
          priceUSD: undefined,
          volumeUSD: undefined,
          context: opts.context,
        } satisfies BatchTokenMarketResult
      })
    })

    // 等待当前并发批次完成，并按顺序添加到结果
    const batchResults = await Promise.all(batchPromises)
    // 按批次顺序展平结果
    for (const batchResult of batchResults) {
      for (const result of batchResult) {
        results.set(result.tokenId, result)
      }
    }
  }

  return results
}

/**
 * Batch query Token.market resolver and get volume data
 *
 * This function queries market data including volume for multiple tokens.
 * Volume is accessed via TokenMarket.volume resolver with duration.
 *
 * @param tokens - Array of token identifiers (chain + address)
 * @param duration - Volume duration (defaults to DAY for 24h volume)
 * @param options - Batch query options
 * @returns Map of token ID to market data including volume
 */
export async function batchQueryTokenMarketsWithVolume(
  tokens: Array<{ chain: Chain; address: string; id?: string }>,
  duration: HistoryDuration,
  options: BatchTokenMarketOptions = {}
): Promise<Map<string, BatchTokenMarketResult>> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const mergedContext = {
    ...opts.context,
  }
  const batchContext = {
    ...mergedContext,
    ...(tokens.map((token) => token.id || `${token.chain}:${token.address}`).map((tokenId) => ({ [tokenId]: mergedContext }))),
  }
  const results = new Map<string, BatchTokenMarketResult>()

  if (tokens.length === 0) {
    return results
  }

  // Import volume service
  const { getTokenVolume } = await import('../services/tokenMarketService.js')

  // ✅ 批量查询 Token Markets（实现批处理和并发控制）
  // Batch query Token Markets (implement batch processing and concurrency control)
  // 1. 将 tokens 分成多个批次（batchSize）
  const batches: Array<Array<{ chain: Chain; address: string; id?: string }>> = []
  for (let i = 0; i < tokens.length; i += opts.batchSize) {
    batches.push(tokens.slice(i, i + opts.batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || tokens.length > 10) {
    getLogger().debug('batchQueryTokenMarketsWithVolume: Processing queries with batching and concurrency control', {
      ...batchContext,
      totalTokens: tokens.length,
      batchSize: opts.batchSize,
      concurrency: opts.concurrency,
      totalBatches: batches.length,
      duration,
    })
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  for (let i = 0; i < batches.length; i += opts.concurrency) {
    const concurrentBatches = batches.slice(i, i + opts.concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      const batchResults = await Promise.allSettled(
        batch.map(async (token) => {
          const tokenId = token.id || `${token.chain}:${token.address}`

          try {
            // Fetch market data and volume in parallel
            const [marketData, volumeData] = await Promise.all([
              getTokenMarketData(token.chain, token.address, opts.currency),
              getTokenVolume(token.chain, token.address, duration , opts.currency).catch(() => null),
            ])

            // Extract market data values
            const totalValueLockedUSD = marketData.totalValueLocked?.value
              ? safeParseFloat(marketData.totalValueLocked.value)
              : undefined

            const priceUSD = marketData.price?.value
              ? safeParseFloat(marketData.price.value)
              : undefined

            // Extract volume data
            const volumeUSD = volumeData?.value
              ? safeParseFloat(volumeData.value)
              : undefined

            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              totalValueLockedUSD,
              priceUSD,
              volumeUSD,
              context: batchContext,
            } satisfies BatchTokenMarketResult
          } catch (error) {
            if (!opts.continueOnError) {
              throw error
            }

            getLogger().debug('batchQueryTokenMarketsWithVolume: Failed to fetch market data', {
              tokenId,
              chain: token.chain,
              address: token.address,
              error: error instanceof Error ? error.message : String(error),
            })

            // Return null data for failed tokens
            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              totalValueLockedUSD: undefined,
              priceUSD: undefined,
              volumeUSD: undefined,
              context: batchContext,
            } satisfies BatchTokenMarketResult
          }
        })
      )

      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        }
        const token = batch[index]
        const tokenId = token.id || `${token.chain}:${token.address}`
        return {
          tokenId,
          chain: token.chain,
          address: token.address,
          totalValueLockedUSD: undefined,
          priceUSD: undefined,
          volumeUSD: undefined,
          context: batchContext,
        } satisfies BatchTokenMarketResult
      })
    })

    // 等待当前并发批次完成，并按顺序添加到结果
    const batchResults = await Promise.all(batchPromises)
    // 按批次顺序展平结果
    for (const batchResult of batchResults) {
      for (const result of batchResult) {
        results.set(result.tokenId, result)
      }
    }
  }

  return results
}

