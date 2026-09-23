import { beforeEach, describe, expect, it } from '@jest/globals'
import { loadGetPositionConfig } from '../services/config/getPositionConfig.js'
import { loadGetRewardsConfig } from '../services/config/getRewardsConfig.js'
import { loadTransactionsConfig } from '../services/config/transactionsConfig.js'
import {
  ensureLocalDataTierEnvApplied,
  resetLocalDataTierEnvForTests,
} from './applyLocalDataTier.js'

describe('applyLocalDataTier', () => {
  beforeEach(() => {
    resetLocalDataTierEnvForTests()
    delete process.env.LOCAL_DATA_TIER
    delete process.env.LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL = 'true'
    process.env.EXPLORE_STATS_INCLUDE_BOOSTED_APR = 'true'
    process.env.EXPLORE_STATS_INCLUDE_PRICE_HISTORY = 'true'
    delete process.env.TRANSACTIONS_USE_SUBGRAPH
    delete process.env.GET_POSITION_USE_SUBGRAPH
    delete process.env.GET_POSITION_USE_EXTERNAL_API
    delete process.env.GET_POSITION_API_ENABLED
    delete process.env.GET_REWARDS_USE_EXTERNAL_API
    delete process.env.GET_REWARDS_API_ENABLED
    delete process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED
    delete process.env.INTERFACE_DATA_API_FORWARD_ENABLED
    delete process.env.PROTECTION_EXTERNAL_API_ENABLED
    delete process.env.FEEDATA_EXTERNAL_API_ENABLED
    delete process.env.QUOTE_ATTACH_GAS_ESTIMATES
    delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    delete process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
  })

  it('should apply tier B overrides including transactions and get position / rewards flags', () => {
    process.env.LOCAL_DATA_TIER = 'B'
    ensureLocalDataTierEnvApplied()
    expect(process.env.USE_LOCAL_ONLY).toBe('true')
    expect(process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL).toBe('false')
    expect(process.env.EXPLORE_STATS_INCLUDE_BOOSTED_APR).toBe('false')
    expect(process.env.TRANSACTIONS_USE_SUBGRAPH).toBe('false')
    expect(process.env.GET_POSITION_USE_SUBGRAPH).toBe('false')
    expect(process.env.GET_POSITION_USE_EXTERNAL_API).toBe('false')
    expect(process.env.GET_POSITION_API_ENABLED).toBe('false')
    expect(process.env.GET_REWARDS_USE_EXTERNAL_API).toBe('false')
    expect(process.env.GET_REWARDS_API_ENABLED).toBe('false')
    expect(process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED).toBe('false')
    expect(process.env.INTERFACE_DATA_API_FORWARD_ENABLED).toBe('false')
    expect(process.env.PROTECTION_EXTERNAL_API_ENABLED).toBe('false')
    expect(process.env.FEEDATA_EXTERNAL_API_ENABLED).toBe('false')
    expect(process.env.QUOTE_ATTACH_GAS_ESTIMATES).toBe('true')
    expect(process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL).toBe('0')
    expect(process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED).toBe('false')

    expect(loadTransactionsConfig().useSubgraph).toBe(false)
    const pos = loadGetPositionConfig()
    expect(pos.useSubgraph).toBe(false)
    expect(pos.useExternalAPI).toBe(false)
    expect(pos.apiEnabled).toBe(false)
    const rewards = loadGetRewardsConfig()
    expect(rewards.useExternalAPI).toBe(false)
    expect(rewards.apiEnabled).toBe(false)
  })

  it('should set INCLUDE_PRICE_HISTORY false when LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY=true', () => {
    process.env.LOCAL_DATA_TIER = 'B'
    process.env.LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY = 'true'
    ensureLocalDataTierEnvApplied()
    expect(process.env.EXPLORE_STATS_INCLUDE_PRICE_HISTORY).toBe('false')
  })

  it('should apply tier A overrides including GET_POSITION_USE_SUBGRAPH=false', () => {
    process.env.LOCAL_DATA_TIER = 'A'
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.GET_POSITION_USE_SUBGRAPH = 'true'
    ensureLocalDataTierEnvApplied()
    expect(process.env.USE_LOCAL_ONLY).toBe('true')
    expect(process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL).toBe('true')
    expect(process.env.GET_POSITION_USE_SUBGRAPH).toBe('false')
    expect(process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED).toBe('false')
    expect(process.env.INTERFACE_DATA_API_FORWARD_ENABLED).toBe('false')
    expect(process.env.PROTECTION_EXTERNAL_API_ENABLED).toBe('false')
    expect(process.env.FEEDATA_EXTERNAL_API_ENABLED).toBe('false')
    expect(process.env.QUOTE_ATTACH_GAS_ESTIMATES).toBe('true')
    expect(process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL).toBe('0')
    expect(process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED).toBe('false')
    expect(loadGetPositionConfig().useSubgraph).toBe(false)
  })

  it('should be idempotent', () => {
    process.env.LOCAL_DATA_TIER = 'B'
    ensureLocalDataTierEnvApplied()
    process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL = 'true'
    process.env.TRANSACTIONS_USE_SUBGRAPH = 'true'
    ensureLocalDataTierEnvApplied()
    expect(process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL).toBe('true')
    expect(process.env.TRANSACTIONS_USE_SUBGRAPH).toBe('true')
  })
})
