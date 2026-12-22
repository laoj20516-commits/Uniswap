import { afterEach, describe, expect, it } from '@jest/globals'
import { ALL_NETWORKS_ARG } from '../../constants/enabledChains.js'
import {
  DEFAULT_EXPLORE_STATS_CONFIG,
  loadExploreStatsConfig,
  mergeExploreStatsConfigForChainId,
  parseExploreStatsEnvBool,
} from './exploreStatsConfig.js'

describe('exploreStatsConfig', () => {
  const keys = [
    'EXPLORE_STATS_ENABLE_CACHE',
    'EXPLORE_STATS_STALE_WHILE_REVALIDATE',
    'EXPLORE_STATS_ENABLE_VALIDATION',
    'EXPLORE_STATS_ENABLE_DETAILED_LOGGING',
    'EXPLORE_STATS_SORT_POOLS_BY_TVL',
    'EXPLORE_STATS_SORT_TOKENS_BY_VOLUME',
    'EXPLORE_STATS_INCLUDE_TOKEN_STATS',
    'EXPLORE_STATS_INCLUDE_POOL_STATS',
    'EXPLORE_STATS_FILTER_TESTNETS',
    'EXPLORE_STATS_FILTER_SPAM_TOKENS',
    'EXPLORE_STATS_INCLUDE_PRICE_HISTORY',
    'EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL',
    'EXPLORE_STATS_INCLUDE_MULTI_PERIOD_VOLUME',
    'EXPLORE_STATS_INCLUDE_BOOSTED_APR',
  ] as const

  const snapshot: Record<string, string | undefined> = {}

  afterEach(() => {
    for (const k of keys) {
      if (snapshot[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = snapshot[k]
      }
    }
  })

  function stashEnv(): void {
    for (const k of keys) {
      snapshot[k] = process.env[k]
      delete process.env[k]
    }
  }

  it('parseExploreStatsEnvBool should treat true/1/yes as true and false/0/no as false', () => {
    process.env._T = 'true'
    expect(parseExploreStatsEnvBool('_T', false)).toBe(true)
    process.env._T = 'FALSE'
    expect(parseExploreStatsEnvBool('_T', true)).toBe(false)
    delete process.env._T
    expect(parseExploreStatsEnvBool('_MISSING', true)).toBe(true)
  })

  it('should keep enableCache true when EXPLORE_STATS_ENABLE_CACHE=true (regression: old !== true logic disabled cache)', () => {
    stashEnv()
    process.env.EXPLORE_STATS_ENABLE_CACHE = 'true'
    expect(loadExploreStatsConfig().enableCache).toBe(true)
  })

  it('should disable cache when EXPLORE_STATS_ENABLE_CACHE=false', () => {
    stashEnv()
    process.env.EXPLORE_STATS_ENABLE_CACHE = 'false'
    expect(loadExploreStatsConfig().enableCache).toBe(false)
  })

  it('should keep includePriceHistory true when EXPLORE_STATS_INCLUDE_PRICE_HISTORY=true', () => {
    stashEnv()
    process.env.EXPLORE_STATS_INCLUDE_PRICE_HISTORY = 'true'
    expect(loadExploreStatsConfig().includePriceHistory).toBe(true)
  })
})

describe('mergeExploreStatsConfigForChainId', () => {
  const skipAllKey = 'EXPLORE_STATS_ALL_NETWORKS_SKIP_HEAVY' as const
  const skipPerChainKey = 'EXPLORE_STATS_PER_CHAIN_SKIP_HEAVY' as const
  let prevSkipAll: string | undefined
  let prevSkipPerChain: string | undefined

  afterEach(() => {
    if (prevSkipAll === undefined) {
      delete process.env[skipAllKey]
    } else {
      process.env[skipAllKey] = prevSkipAll
    }
    if (prevSkipPerChain === undefined) {
      delete process.env[skipPerChainKey]
    } else {
      process.env[skipPerChainKey] = prevSkipPerChain
    }
  })

  it('should strip GraphQL price fallback and boosted APR for a numeric chain id by default', () => {
    prevSkipAll = process.env[skipAllKey]
    prevSkipPerChain = process.env[skipPerChainKey]
    delete process.env[skipAllKey]
    delete process.env[skipPerChainKey]
    const c = mergeExploreStatsConfigForChainId('1', DEFAULT_EXPLORE_STATS_CONFIG, {
      includePriceHistory: true,
      fetchPriceHistoryFromGraphQL: true,
      includeBoostedApr: true,
    })
    expect(c.includePriceHistory).toBe(false)
    expect(c.fetchPriceHistoryFromGraphQL).toBe(false)
    expect(c.includeBoostedApr).toBe(false)
  })

  it('should keep heavy options for a numeric chain id when EXPLORE_STATS_PER_CHAIN_SKIP_HEAVY=false', () => {
    prevSkipPerChain = process.env[skipPerChainKey]
    process.env[skipPerChainKey] = 'false'
    const c = mergeExploreStatsConfigForChainId('10', DEFAULT_EXPLORE_STATS_CONFIG, {
      includePriceHistory: true,
      fetchPriceHistoryFromGraphQL: true,
      includeBoostedApr: true,
    })
    expect(c.includePriceHistory).toBe(true)
    expect(c.fetchPriceHistoryFromGraphQL).toBe(true)
    expect(c.includeBoostedApr).toBe(true)
  })

  it('should strip price history and boosted APR for ALL_NETWORKS when skip-heavy defaults on', () => {
    prevSkipAll = process.env[skipAllKey]
    delete process.env[skipAllKey]
    const c = mergeExploreStatsConfigForChainId(ALL_NETWORKS_ARG, DEFAULT_EXPLORE_STATS_CONFIG, {
      includePriceHistory: true,
      fetchPriceHistoryFromGraphQL: true,
      includeBoostedApr: true,
    })
    expect(c.includePriceHistory).toBe(false)
    expect(c.fetchPriceHistoryFromGraphQL).toBe(false)
    expect(c.includeBoostedApr).toBe(false)
  })

  it('should keep heavy options for ALL_NETWORKS when EXPLORE_STATS_ALL_NETWORKS_SKIP_HEAVY=false', () => {
    prevSkipAll = process.env[skipAllKey]
    process.env[skipAllKey] = 'false'
    const c = mergeExploreStatsConfigForChainId(ALL_NETWORKS_ARG, DEFAULT_EXPLORE_STATS_CONFIG, {})
    expect(c.includePriceHistory).toBe(DEFAULT_EXPLORE_STATS_CONFIG.includePriceHistory)
    expect(c.includeBoostedApr).toBe(DEFAULT_EXPLORE_STATS_CONFIG.includeBoostedApr)
  })
})
