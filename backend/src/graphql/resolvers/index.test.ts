/**
 * 聚合入口 `resolvers`：锁定顶层 GraphQL 类型名与核心命名空间，避免漏接或重复导出。
 */
import { describe, expect, it } from '@jest/globals'
import { GraphQLScalarType } from 'graphql'
import { resolvers } from './index.js'

/** 与 `index.ts` 中 `resolvers` 对象顶层键保持一致；新增类型解析器时请同步更新。 */
const EXPECTED_TOP_LEVEL_KEYS = [
  'Query',
  'Mutation',
  'Subscription',
  'AWSJSON',
  'EthereumAddress',
  'V3Pool',
  'V2Pair',
  'V4Pool',
  'Token',
  'TokenProject',
  'TokenMarket',
  'TokenProjectMarket',
  'ProtectionInfo',
  'BlockaidFees',
  'FeeData',
  'Amount',
  'TimestampedAmount',
  'TimestampedOhlc',
  'PriceHighLow',
  'NftCollection',
  'NftCollectionEdge',
  'NftCollectionConnection',
  'NftCollectionMarket',
  'NftContract',
  'PageInfo',
  'NftOrder',
  'NftOrderConnection',
  'NftOrderEdge',
  'QuotePoolInfo',
  'QuoteTokenInfo',
  'QuoteV2PairInfo',
  'PoolsForPairResponse',
  'V4PoolHook',
  'RewardsCampaign',
  'V3PoolTick',
  'V4PoolTick',
  'Image',
  'Dimensions',
  'IPool',
  'PoolTransaction',
  'TimestampedPoolPrice',
  'AmountChange',
  'AssetActivity',
  'AssetActivityConnection',
  'AssetActivityEdge',
  'Transaction',
  'TransactionNotification',
  'TokenAmount',
  'ApplicationContract',
  'DescriptionTranslations',
  'PushNotification',
  'NftActivity',
  'NftAsset',
  'NftAssetRarity',
  'NftAssetTrait',
  'NftBalance',
  'NftCollectionBalance',
  'NftCollectionMarketplace',
  'NftCollectionTrait',
  'NftCollectionTraitStats',
  'NftFee',
  'NftProfile',
  'NftRouteResponse',
  'NftTrade',
  'OffRampServiceProvider',
  'OnRampServiceProvider',
  'AssetChange',
  'TokenTransfer',
  'NftTransfer',
  'OnRampTransfer',
  'TokenApproval',
  'NftApproval',
  'NftApproveForAll',
  'OffRampTransfer',
  'ActivityDetails',
  'TransactionDetails',
  'SwapOrderDetails',
  'OnRampTransactionDetails',
  'OffRampTransactionDetails',
  'Portfolio',
  'TokenBalance',
  'NetworkFee',
  'Status',
  'NftActivityConnection',
  'NftActivityEdge',
  'NftAssetConnection',
  'NftAssetEdge',
  'NftBalanceConnection',
  'NftBalanceEdge',
  'NftCollectionBalanceConnection',
  'NftCollectionBalanceEdge',
] as const

function sortedKeys(obj: object): string[] {
  return Object.keys(obj).sort()
}

describe('graphql resolvers index', () => {
  it('should export exactly the expected top-level resolver map keys', () => {
    expect(sortedKeys(resolvers)).toEqual([...EXPECTED_TOP_LEVEL_KEYS].sort())
  })

  it('should wire Query / Mutation / Subscription with non-empty field maps', () => {
    expect(resolvers.Query).toBeDefined()
    expect(typeof resolvers.Query).toBe('object')
    expect(Object.keys(resolvers.Query as object).length).toBeGreaterThanOrEqual(25)

    expect(resolvers.Mutation).toBeDefined()
    expect(typeof resolvers.Mutation).toBe('object')
    expect(Object.keys(resolvers.Mutation as object).length).toBeGreaterThan(0)

    expect(resolvers.Subscription).toBeDefined()
    expect(typeof resolvers.Subscription).toBe('object')
    expect(Object.keys(resolvers.Subscription as object).length).toBeGreaterThan(0)
  })

  it('should register custom scalars', () => {
    expect(resolvers.EthereumAddress).toBeInstanceOf(GraphQLScalarType)
    expect((resolvers.EthereumAddress as GraphQLScalarType).name).toBe('EthereumAddress')

    expect(resolvers.AWSJSON).toBeDefined()
    const j = resolvers.AWSJSON as Record<string, unknown>
    expect(typeof j.parseValue).toBe('function')
    expect(typeof j.serialize).toBe('function')
    expect(typeof j.parseLiteral).toBe('function')
  })

  it('should attach object field resolvers for representative types', () => {
    const check = (name: keyof typeof resolvers) => {
      const v = resolvers[name]
      expect(v).toBeDefined()
      expect(typeof v).toBe('object')
      expect(Object.keys(v as object).length).toBeGreaterThan(0)
    }

    check('V3Pool')
    check('V2Pair')
    check('V4Pool')
    check('Token')
    check('Portfolio')
  })
})
