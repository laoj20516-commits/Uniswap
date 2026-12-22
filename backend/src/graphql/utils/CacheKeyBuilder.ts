/**
 * Unified Cache Key Builder
 *
 * Provides a centralized interface for generating cache keys across the application.
 * Ensures consistency and type safety for all cache key generation.
 *
 * ⚠️ 重要说明：此文件中的缓存键层级（CacheLayer）与区块链网络层级（NetworkLayer）是不同的概念：
 *
 * - CacheLayer（缓存层级）：
 *   - LAYER1: 基础数据缓存（Token 实体、Chain 配置等长期缓存）
 *   - LAYER2: 查询结果缓存（Token 查询、Pool 列表等中期缓存）
 *   - LAYER3: 市场数据缓存（价格、交易量等短期缓存，存储在 Redis）
 *
 * - NetworkLayer（区块链网络层级）：
 *   - L1: 基础层区块链（如 Ethereum、Polygon）
 *   - L2: 二层网络（如 Arbitrum、Base、Soneium）
 *
 * 主要用途：为各 GraphQL Query / Mutation / Subscription 字段生成统一缓存键。
 * 入口方法：query(params)、mutation(params)、subscription(params)。
 * 单字段方法（与 Query 字段一一对应）：convert、tokens、token、v3Pool、v4Pool、searchTokens 等；
 * 工具方法：generic、parse、validate、getLayer、isType、isLayer。
 *
 * 缓存键规则（按实际请求解析）：
 * - 根据实际请求参数解析结果生成键；有 chain + 对应 address 即可判断代币身份。
 * - 地址不符合标准（null/空/占位符 DEFAULT_NATIVE_ADDRESS、0x0000、NATIVE 等）视为该链原生代币，键中统一用空字符串。
 * - 非原生代币仅做大小写等规范化，不转换为 DEFAULT_NATIVE_ADDRESS；解析正确则判断正确。
 *
 * @module utils/CacheKeyBuilder
 * @since v1.0.0
 */

import type { Maybe } from '../../constants/chainAddresses.js'
import {
  CURRENCY_SYMBOL_TO_DEFAULT_CHAIN,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../constants/chainAddresses.js'
import { CacheLayer, getCacheLayerFromKey } from '../../interfaces/CacheLayer.js'
import { getChainId } from '../client.js'
import { GRAPHQL_NATIVE_DISPLAY_CACHE_VERSION } from '../services/graphqlNativeTokenDisplay.js'
import { currencyFromChainAndAddress, isNativeCurrency } from './currencyResolver.js'
import {
  AddressValidator,
  isNativeTokenAddress,
  resolveGraphqlChainFromTokenFields,
} from './validation.js'
// ✅ 原生判断：先解析为 Currency，再按 isNativeCurrency 精准分支（与 quote、convert、getLogoUrlForToken 一致）
import { Chain } from '../../types/chain.js'
import { Currency, GraphQLTypename, HistoryDuration, ProtocolVersion } from '../../types/graphql.js'
import type {
  DeferDirectiveArgs,
  // IPool types
  IPoolCumulativeVolumeArgs,
  IPoolHistoricalVolumeArgs,
  IPoolPriceHistoryArgs,
  IPoolTransactionsArgs,
  // Mutation types
  Mutation,
  MutationAssetActivityArgs,
  MutationHeartbeatArgs,
  MutationUnsubscribeArgs,
  // NFT types
  NftAssetListingsArgs,
  NftCollectionMarketFloorPricePercentChangeArgs,
  NftCollectionMarketMarketplacesArgs,
  NftCollectionMarketSalesArgs,
  NftCollectionMarketsArgs,
  NftCollectionMarketVolumeArgs,
  NftCollectionMarketVolumePercentChangeArgs,
  // Portfolio types
  PortfolioAssetActivitiesArgs,
  PortfolioTokensTotalDenominatedValueChangeArgs,
  // Query types
  Query,
  QueryConvertArgs,
  QueryDailyProtocolTvlArgs,
  QueryHistoricalProtocolVolumeArgs,
  QueryIsV3SubgraphStaleArgs,
  QueryNftActivityArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftCollectionsArgs,
  QueryNftRouteArgs,
  QueryPortfoliosArgs,
  QuerySearchTokensArgs,
  QueryTokenArgs,
  QueryTokenProjectsArgs,
  QueryTokensArgs,
  QueryTopCollectionsArgs,
  QueryTopTokensArgs,
  QueryTopV2PairsArgs,
  QueryTopV3PoolsArgs,
  QueryTopV4PoolsArgs,
  QueryTransactionNotificationArgs,
  QueryV2PairArgs,
  QueryV2TransactionsArgs,
  QueryV3PoolArgs,
  QueryV3PoolsForTokenPairArgs,
  QueryV3TransactionsArgs,
  QueryV4PoolArgs,
  QueryV4PoolsForTokenPairArgs,
  QueryV4TransactionsArgs,
  // Subscription types
  Subscription,
  SubscriptionObject,
  SubscriptionOnAssetActivityArgs,
  SubscriptionResolveFn,
  SubscriptionSubscribeFn,
  SubscriptionSubscriberObject,
  // Token field resolver types
  TokenMarketArgs,
  TokenMarketHistoricalTvlArgs,
  TokenMarketHistoricalVolumeArgs,
  TokenMarketOhlcArgs,
  TokenMarketPriceHighLowArgs,
  TokenMarketPriceHistoryArgs,
  TokenMarketPricePercentChangeArgs,
  TokenMarketVolumeArgs,
  TokenProjectMarketPriceHighLowArgs,
  TokenProjectMarketPriceHistoryArgs,
  TokenProjectMarketPricePercentChangeArgs,
  TokenProjectMarketsArgs,
  TokenV2TransactionsArgs,
  TokenV3TransactionsArgs,
  TokenV4TransactionsArgs,
  // V2Pair types
  V2PairCumulativeVolumeArgs,
  V2PairHistoricalVolumeArgs,
  V2PairPriceHistoryArgs,
  V2PairTransactionsArgs,
  // V3Pool types
  V3PoolCumulativeVolumeArgs,
  V3PoolHistoricalVolumeArgs,
  V3PoolPriceHistoryArgs,
  V3PoolTicksArgs,
  V3PoolTransactionsArgs,
  // V4Pool types
  V4PoolCumulativeVolumeArgs,
  V4PoolHistoricalVolumeArgs,
  V4PoolPriceHistoryArgs,
  V4PoolTicksArgs,
  V4PoolTransactionsArgs,
} from '../../types/graphql.queries.js'

/**
 * 主链类型（14条主链，测试网已移除）
 * 只包含配置的主链，不包含测试网
 *
 * ✅ 与 backend/src/utils/chainValidation.ts 中的 SUPPORTED_CHAIN_IDS 保持一致
 * ✅ 与 backend/src/types/graphql.ts 中的 Chain 枚举值对应
 * ✅ 与 backend/src/types/tradingApi.ts 中的 ChainId 枚举值对应
 *
 * 顺序匹配前端 packages/uniswap/src/features/chains/types.ts 中的 SUPPORTED_CHAIN_IDS：
 * 1. Ethereum (1)
 * 2. Unichain (130)
 * 3. Polygon (137)
 * 4. Arbitrum (42161)
 * 5. Optimism (10)
 * 6. Base (8453)
 * 7. BNB (56)
 * 8. Blast (81457)
 * 9. Avalanche (43114)
 * 10. Celo (42220)
 * 11. Worldchain (480)
 * 12. Soneium (1868)
 * 13. Zora (7777777)
 * 14. ZkSync (324)
 */

/**
 * Chain 类型别名
 * 使用 UniverseChainIdEnum 作为基础类型，但允许其他链值
 */

/**
 * Cache Key Types
 * 定义所有缓存键的类型前缀
 */
export enum CacheKeyTypeEnum {
  // Layer 1: 基础数据缓存
  TOKEN = GraphQLTypename.Token,
  TOKEN_PROJECT = GraphQLTypename.TokenProject,

  // Layer 2: 查询结果缓存
  TOP_V3_POOLS = GraphQLTypename.V3Pool,
  TOP_V2_PAIRS = GraphQLTypename.V2Pair,
  TOP_V4_POOLS = GraphQLTypename.V4Pool,
  V2_TRANSACTIONS = GraphQLTypename.PoolTransaction, // 使用 PoolTransaction 类型
  V3_TRANSACTIONS = GraphQLTypename.PoolTransaction, // 使用 PoolTransaction 类型
  V4_TRANSACTIONS = GraphQLTypename.PoolTransaction, // 使用 PoolTransaction 类型
  TOP_TOKENS = GraphQLTypename.Token,
  TOKEN_PROJECT_TOKENS = GraphQLTypename.Token, // TokenProject.tokens 返回 Token 数组
  SWAPPABLE_TOKENS = GraphQLTypename.Token, // 返回 Token 数组
  POOLS = GraphQLTypename.V3Pool, // 默认使用 V3Pool，实际可能是 V2Pair 或 V4Pool
  POOL_DATA = GraphQLTypename.V3Pool, // 默认使用 V3Pool
  TRANSACTIONS = GraphQLTypename.Transaction, // 使用 Transaction 类型
  TOKENLIST = GraphQLTypename.Token, // Token 列表

  // Layer 3: 市场数据缓存（Redis）
  TOKEN_MARKET = GraphQLTypename.TokenMarket,
  TOKEN_FEE_DATA = GraphQLTypename.FeeData, // 使用 FeeData 类型
  TOKEN_PROTECTION_INFO = GraphQLTypename.ProtectionInfo, // 使用 ProtectionInfo 类型
  TOKEN_PRICE = GraphQLTypename.Amount, // 价格是 Amount 类型
  TOKEN_PRICE_HISTORY = GraphQLTypename.TimestampedAmount, // 价格历史是 TimestampedAmount 数组
  FEE_DATA = GraphQLTypename.FeeData,

  // 其他
  V4_REWARDS_CAMPAIGN = GraphQLTypename.RewardsCampaign, // 使用 RewardsCampaign 类型
  PROTOCOL_VOLUME = GraphQLTypename.Amount, // 协议交易量是 Amount 类型
  EXCHANGE_RATE = GraphQLTypename.Amount, // 汇率是 Amount 类型
  NFT_COLLECTIONS = GraphQLTypename.NftCollection,
  NFTS = GraphQLTypename.NftAsset, // 使用 NftAsset 类型
  REWARDS = GraphQLTypename.RewardsCampaign,
  PROTECTION_INFO = GraphQLTypename.ProtectionInfo,
  HISTORICAL_TVL = GraphQLTypename.TimestampedAmount, // 历史 TVL 是 TimestampedAmount 数组
  HISTORICAL_PRICE = GraphQLTypename.TimestampedAmount, // 历史价格是 TimestampedAmount 数组
  TOKEN_RANKINGS = GraphQLTypename.Token, // Token 排名是 Token 数组
  SEARCH_TOKENS = GraphQLTypename.Token, // 搜索结果 is Token 数组
  GET_PAIR = GraphQLTypename.V2Pair, // 使用 V2Pair 类型
  GET_REWARDS = GraphQLTypename.RewardsCampaign, // 使用 RewardsCampaign 类型
  LIST_POOLS = GraphQLTypename.V3Pool, // 默认使用 V3Pool
  LOGO_URI = GraphQLTypename.Image, // Logo URI 是 Image 类型
  IMAGE = GraphQLTypename.Image,
  /** 图片二进制内容缓存（Buffer），与 Image 对象缓存键分离，避免类型覆盖 */
  IMAGE_CONTENT = 'ImageContent',
  // DNS 相关缓存
  DNS = 'DNS', // DNS 解析结果
  DNS_HEALTH = 'DNS_HEALTH', // DNS 服务器健康状态
  // Meta/OG 缓存（与 apps/web/functions/utils/cache.ts Data 一致）
  META_TOKEN = 'meta:token',
  META_POOL = 'meta:pool',
}

/** Meta/OG 缓存存储名（与 apps/web/functions/utils/cache.ts 的 CACHE_NAME 对应，caches.open(CACHE_NAME)）；仅作文档/对齐用途，后端统一内存缓存不使用此命名空间。 */
export const META_CACHE_NAME = 'functions-cache' as const

/** Bundle 缓存键（ETH 价格，convert derivedETH 路径）；与 schema Currency(ETH)、前端 address: 'ETH' 对齐；单点定义供 currencyService/cacheWarmup 使用 */
export const CURRENCY_ETH_BUNDLE_KEY = 'currency:ETH'

/** Swappable Tokens 缓存键前缀（与 CacheTTL.getTTLByKeySync、CacheCleanupManager 匹配） */
export const SWAPPABLE_TOKENS_KEY_PREFIX = 'swappableTokens'

/**
 * CACHE_TTL 常量名 → 缓存键前缀（键的第一段）的映射。
 * 值在运行时均为字符串，用作缓存键前缀，与 CacheKeys.xxx() 生成的首段一致。
 * 供 redis.ts cleanupRedisCacheByType、CacheCleanupManager 等按类型清理 Redis 时使用，与 CacheKeys.xxx() 生成的键格式一致。
 * 键名与 backend/src/graphql/utils/CacheTTL.ts 的 CACHE_TTL 键一致；值为对应 CacheKeyBuilder 方法生成键的首段（如 exploreStats、protocolStats、CacheKeyTypeEnum.XXX）。
 *
 * 匹配约定：本映射中的键必须存在于 CacheTTL.CACHE_TTL，且「值」必须与 CacheKeys.xxx() 实际生成的键首段一致；
 * CacheTTL.getTTLByKeySync 按 key.startsWith(前缀) 匹配，故 CacheKeyBuilder 生成的键前缀与 getTTLByKeySync 中的分支须一致。
 */
export const CACHE_TYPE_TO_KEY_PREFIX: Readonly<Record<string, string | CacheKeyTypeEnum>> = {
  // 按类型清理：与 CacheTTL.CACHE_TTL 键名一致，值为 CacheKeys.xxx() 实际生成的键首段
  LIST_POOLS: CacheKeyTypeEnum.LIST_POOLS,
  LIST_POSITIONS: 'position',
  GET_PAIR: CacheKeyTypeEnum.GET_PAIR,
  GET_REWARDS: CacheKeyTypeEnum.GET_REWARDS,
  GET_POSITION: 'position',
  EXPLORE_STATS: 'exploreStats',
  PROTOCOL_STATS: 'protocolStats',
  TOKEN_RANKINGS: CacheKeyTypeEnum.TOKEN_RANKINGS,
  BUNDLE: CURRENCY_ETH_BUNDLE_KEY,
  SEARCH_TOKENS: CacheKeyTypeEnum.SEARCH_TOKENS,
  TOKEN: CacheKeyTypeEnum.TOKEN,
  TOKEN_PROJECT: CacheKeyTypeEnum.TOKEN_PROJECT,
  TOKEN_PROJECTS: 'tokenProjects',
  TOKEN_PROJECT_TOKENS: 'tokenProjectTokens',
  TOKEN_PROJECT_MARKETS: 'tokenProjectMarkets',
  POOL_LIST: CacheKeyTypeEnum.TOP_V3_POOLS,
  V2_PAIRS_LIST: CacheKeyTypeEnum.TOP_V2_PAIRS,
  V4_POOLS_LIST: CacheKeyTypeEnum.TOP_V4_POOLS,
  TRANSACTIONS: CacheKeyTypeEnum.V2_TRANSACTIONS,
  V2_TRANSACTIONS: CacheKeyTypeEnum.V2_TRANSACTIONS,
  V3_TRANSACTIONS: CacheKeyTypeEnum.V3_TRANSACTIONS,
  V4_TRANSACTIONS: CacheKeyTypeEnum.V4_TRANSACTIONS,
  TOP_TOKENS: CacheKeyTypeEnum.TOP_TOKENS,
  SWAPPABLE_TOKENS: SWAPPABLE_TOKENS_KEY_PREFIX,
  TOKEN_PRICE: CacheKeyTypeEnum.TOKEN_PRICE,
  TOKEN_MARKET: CacheKeyTypeEnum.TOKEN_MARKET,
  TOKEN_FEE_DATA: CacheKeyTypeEnum.TOKEN_FEE_DATA,
  TOKEN_PRICE_HISTORY: CacheKeyTypeEnum.TOKEN_PRICE_HISTORY,
  CONVERT: 'convert',
  PORTFOLIOS: 'portfolios',
  EXCHANGE_RATE: CacheKeyTypeEnum.EXCHANGE_RATE,
  CONVERSION_PROXY: 'conversionProxy',
  TRM_SCREEN: 'trmScreen',
  POOL_DATA: CacheKeyTypeEnum.POOL_DATA,
  V4_POOL_DATA: 'v4Pool',
  V4_REWARDS_CAMPAIGN: 'v4RewardsCampaign',
  V4_POOL_CUMULATIVE_VOLUME: 'v4PoolCumulativeVolume',
  V4_POOL_LIQUIDITY_CHANGE_24H: 'v4PoolLiquidityChange24h',
  PROTOCOL_VOLUME: 'historicalProtocolVolume',
  SUBGRAPH_META: 'isV3SubgraphStale',
  DAILY_PROTOCOL_TVL: 'dailyProtocolTvl',
  NFT_ASSETS: 'nftAssets',
  NFT_BALANCES: 'nftBalances',
  NFT_ROUTE: 'nftRoute',
  NFT_ACTIVITY: 'nftActivity',
  NFT_COLLECTION_BALANCES: 'nftCollectionBalances',
  TRANSACTION_NOTIFICATION: 'transactionNotification',
  BLOCK_INFO: 'blockInfo',
  GAS_PRICE: 'gasPrice',
  LOGO_URI: CacheKeyTypeEnum.LOGO_URI,
  IMAGE: CacheKeyTypeEnum.IMAGE,
  DNS: CacheKeyTypeEnum.DNS,
  META_TOKEN: CacheKeyTypeEnum.META_TOKEN,
  META_POOL: CacheKeyTypeEnum.META_POOL,
}

/**
 * 清理时使用的名称（Query 字段名或 UNIFIED_CLEANUP_KEY_PREFIXES 中的名称）→ 实际键前缀。
 * 值在运行时均为字符串，用作缓存键前缀，与 CacheKeys.xxx() 生成的首段一致。
 * 供 CacheCleanupManager.cleanupByKeyType / shortLived / mediumLived 匹配内存键用，与 CacheKeys.xxx() 生成键首段一致。
 */
export const CLEANUP_NAME_TO_KEY_PREFIX: Readonly<Record<string, string | CacheKeyTypeEnum>> = {
  ...CACHE_TYPE_TO_KEY_PREFIX,
  // Query 字段名（SUPPORTED_QUERY_FIELD_KEYS）→ 实际键前缀（与各 static 方法返回键首段一致）
  topV3Pools: CacheKeyTypeEnum.TOP_V3_POOLS,
  topV2Pairs: CacheKeyTypeEnum.TOP_V2_PAIRS,
  topV4Pools: CacheKeyTypeEnum.TOP_V4_POOLS,
  v2Pair: 'v2Pair',
  v3Pool: 'v3Pool',
  v4Pool: 'v4Pool',
  v2Transactions: CacheKeyTypeEnum.V2_TRANSACTIONS,
  v3Transactions: CacheKeyTypeEnum.V3_TRANSACTIONS,
  v4Transactions: CacheKeyTypeEnum.V4_TRANSACTIONS,
  topTokens: CacheKeyTypeEnum.TOP_TOKENS,
  tokens: 'tokens',
  token: CacheKeyTypeEnum.TOKEN,
  convert: 'convert',
  portfolios: 'portfolios',
  tokenProjects: 'tokenProjects',
  searchTokens: CacheKeyTypeEnum.SEARCH_TOKENS,
  tokenRankings: 'tokenRankings',
  listPools: CacheKeyTypeEnum.LIST_POOLS,
  getPair: CacheKeyTypeEnum.GET_PAIR,
  /** Connect GetPool：键格式 getPool:chainId:poolId:protocolVersion（见 CacheKeys.getPool） */
  getPool: 'getPool',
  getRewards: CacheKeyTypeEnum.GET_REWARDS,
  getPosition: 'position',
  listPositions: 'position',
  exploreStats: 'exploreStats',
  protocolStats: 'protocolStats',
  bundle: CURRENCY_ETH_BUNDLE_KEY,
  historicalProtocolVolume: 'historicalProtocolVolume',
  dailyProtocolTvl: 'dailyProtocolTvl',
  isV3SubgraphStale: 'isV3SubgraphStale',
  transactionNotification: 'transactionNotification',
  nftCollections: CacheKeyTypeEnum.NFT_COLLECTIONS,
  nftAssets: 'nftAssets',
  nftBalances: 'nftBalances',
  nftRoute: 'nftRoute',
  nftActivity: 'nftActivity',
  nftCollectionBalances: 'nftCollectionBalances',
  topCollections: 'topCollections',
  v3PoolsForTokenPair: 'v3PoolsForTokenPair',
  v4PoolsForTokenPair: 'v4PoolsForTokenPair',
  tokenProject: CacheKeyTypeEnum.TOKEN_PROJECT,
  // TokenProject.tokens 实际键格式: Token:tokens:CHAIN:ADDRESS（CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS = 'Token'）
  tokenProjectTokens: `${CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS}:tokens`,
  tokenMarket: CacheKeyTypeEnum.TOKEN_MARKET,
  tokenFeeData: CacheKeyTypeEnum.TOKEN_FEE_DATA,
  tokenProtectionInfo: CacheKeyTypeEnum.TOKEN_PROTECTION_INFO,
  pools: CacheKeyTypeEnum.POOLS,
  poolData: CacheKeyTypeEnum.POOL_DATA,
  transactions: CacheKeyTypeEnum.TRANSACTIONS,
  trmScreen: 'trmScreen',
  blockInfo: 'blockInfo',
  gasPrice: 'gasPrice',
  dns: CacheKeyTypeEnum.DNS,
  image: CacheKeyTypeEnum.IMAGE,
  logoURI: CacheKeyTypeEnum.LOGO_URI,
  metaToken: CacheKeyTypeEnum.META_TOKEN,
  metaPool: CacheKeyTypeEnum.META_POOL,
}

/**
 * Cache Key Parameters
 *
 * ✅ 所有缓存键参数类型直接使用 backend/src/types/graphql.queries.ts 中对应的类型
 * ✅ 不使用别名，统一使用 graphql.queries.ts 中的类型名称
 * ✅ 删除所有不在 graphql.queries.ts 中的自定义接口
 *
 * 注意：某些字段解析器方法（如 TokenProject.tokens, TokenProject.markets）需要额外的参数来标识父对象，
 * 这些情况下保留最小化的自定义接口，但优先使用 graphql.queries.ts 中的类型字段
 */

// 字段解析器需要的自定义接口（不在 graphql.queries.ts 中，因为它们是字段解析器，不是查询）
export interface TokenProjectCacheKeyParams {
  projectId?: string
  chain?: Chain
  address?: string
}

export interface TokenProjectTokensCacheKeyParams {
  projectId?: string
  chain?: Chain
  address?: string
  chainOnly?: boolean
}

export interface TokenProjectMarketsCacheKeyParams {
  projectId?: string
  chain?: Chain
  address?: string
  currencies: TokenProjectMarketsArgs['currencies']
}

/**
 * TokenProjectMarket 字段解析器缓存键参数（schema: TokenProjectMarket { priceHistory, pricePercentChange, priceHighLow }）
 * 与 TokenProjectMarkets 区分：此处标识单个 market（project + currency），用于 priceHistory(duration, maxLength) 等字段
 */
export interface TokenProjectMarketCacheKeyParams {
  projectId?: string
  chain?: Chain
  address?: string
  currency: string
}

// 字段解析器需要的自定义接口（Token.v2Transactions, Token.v3Transactions, Token.v4Transactions, Token.market）
// 这些是字段解析器，需要额外的 Token 标识参数（chain, address）
export interface TokenV2TransactionsCacheKeyParams extends TokenV2TransactionsArgs {
  chain: Chain
  address: string
}

export interface TokenV3TransactionsCacheKeyParams extends TokenV3TransactionsArgs {
  chain: Chain
  address: string
}

export interface TokenV4TransactionsCacheKeyParams extends TokenV4TransactionsArgs {
  chain: Chain
  address: string
}

export interface TokenMarketCacheKeyParams extends TokenMarketArgs {
  chain: Chain
  address: string
}

/**
 * IPool 字段缓存键参数（V2Pair/V3Pool/V4Pool 实现 IPool，需 pool 标识 + 字段参数）
 * Schema: interface IPool { cumulativeVolume(duration), historicalVolume(duration), priceHistory(duration), transactions(first, timestampCursor?) }
 */
export interface IPoolFieldCacheKeyParams {
  chain: Chain
  /** V2Pair/V3Pool 为 pair/pool address，V4Pool 为 poolId */
  addressOrPoolId: string
  protocolVersion: ProtocolVersion
}

/**
 * V2Pair 字段解析器缓存键参数（schema: V2Pair implements IPool { cumulativeVolume, historicalVolume, priceHistory, transactions }）
 * 与 IPool 区分：此处仅用于 V2Pair 类型，标识为 chain + pair address，与 server/src/graphql/schema.ts 一致
 */
export interface V2PairFieldCacheKeyParams {
  chain: Chain
  /** V2Pair 的 pair address */
  address: string
}

/**
 * V3Pool 字段解析器缓存键参数（schema: V3Pool implements IPool { cumulativeVolume, historicalVolume, priceHistory, ticks, transactions }）
 * 与 IPool 区分：此处仅用于 V3Pool 类型，标识为 chain + pool address，与 backend/src/graphql/schema.ts 一致
 */
export interface V3PoolFieldCacheKeyParams {
  chain: Chain
  /** V3Pool 的 pool address */
  address: string
}

/**
 * V4Pool 字段解析器缓存键参数（schema: V4Pool { cumulativeVolume, historicalVolume, priceHistory, ticks, transactions }）
 * 与 IPool 区分：此处仅用于 V4Pool 类型，标识为 chain + poolId，与 backend/src/graphql/schema.ts 一致（v4Pool(chain, poolId)）
 */
export interface V4PoolFieldCacheKeyParams {
  chain: Chain
  /** V4Pool 的 poolId */
  poolId: string
}

/**
 * Mutation 根类型（graphql.queries）的字段名，用于缓存键分发
 * 与 type Mutation { assetActivity, heartbeat, unsubscribe } 完全一致，无别名
 */
export type MutationField = Exclude<keyof Mutation, '__typename'>

/**
 * Mutation 各字段对应的 Args 类型（graphql.queries），与 Mutation 类型一一对应，无别名
 */
export type MutationArgsByField = {
  assetActivity: MutationAssetActivityArgs
  heartbeat: MutationHeartbeatArgs
  unsubscribe: MutationUnsubscribeArgs
}

/**
 * Mutation 缓存键参数：field 取自 Mutation，args 取自 MutationArgsByField[field]
 */
export type MutationCacheKeyParams<K extends MutationField = MutationField> = {
  field: K
} & MutationArgsByField[K]

/**
 * Mutation 缓存键参数联合类型（与 graphql.queries 的 Mutation 各字段一一对应）
 */
export type MutationCacheKeyParamsUnion = {
  [K in MutationField]: MutationCacheKeyParams<K>
}[MutationField]

/**
 * Query 根类型（graphql.queries）的字段名，用于缓存键分发
 * 与 type Query { isV3SubgraphStale, topCollections, ... } 完全一致，无别名
 */
export type QueryField = Exclude<keyof Query, '__typename'>

/**
 * exploreStats 缓存键参数（与 exploreStatsService / REST Explore 及 CacheKeys.exploreStats 一致；chainId 为数字链 ID 或 ALL_NETWORKS）
 */
export type ExploreStatsCacheKeyParams = {
  chainId: string
  defaultPoolLimit?: number
  defaultTokenLimit?: number
  sortPoolsByTvl?: boolean
  sortTokensByVolume?: boolean
  includeTokenStats?: boolean
  includePoolStats?: boolean
  filterSpamTokens?: boolean
  includePriceHistory?: boolean
  includeBoostedApr?: boolean
  exploreStatsDetailLevel?: 'summary' | 'full'
}

/**
 * Query 各字段对应的 Args 类型（graphql.queries），与 schema.ts 的 Query 类型一一对应，无别名
 * 仅包含已实现缓存键构建的 Query 字段
 */
export type QueryArgsByField = {
  isV3SubgraphStale: QueryIsV3SubgraphStaleArgs
  historicalProtocolVolume: QueryHistoricalProtocolVolumeArgs
  dailyProtocolTvl: QueryDailyProtocolTvlArgs
  exploreStats: ExploreStatsCacheKeyParams
  topV3Pools: QueryTopV3PoolsArgs
  topV4Pools: QueryTopV4PoolsArgs
  v3Pool: QueryV3PoolArgs
  v4Pool: QueryV4PoolArgs
  v3PoolsForTokenPair: QueryV3PoolsForTokenPairArgs
  v4PoolsForTokenPair: QueryV4PoolsForTokenPairArgs
  v3Transactions: QueryV3TransactionsArgs
  v4Transactions: QueryV4TransactionsArgs
  topV2Pairs: QueryTopV2PairsArgs
  v2Pair: QueryV2PairArgs
  v2Transactions: QueryV2TransactionsArgs
  convert: QueryConvertArgs
  tokens: QueryTokensArgs
  token: QueryTokenArgs
  tokenProjects: QueryTokenProjectsArgs
  searchTokens: QuerySearchTokensArgs
  portfolios: QueryPortfoliosArgs
  topTokens: QueryTopTokensArgs
  topCollections: QueryTopCollectionsArgs
  nftAssets: QueryNftAssetsArgs
  nftCollections: QueryNftCollectionsArgs
  nftBalances: QueryNftBalancesArgs
  nftRoute: QueryNftRouteArgs
  nftActivity: QueryNftActivityArgs
  nftCollectionBalances: QueryNftCollectionBalancesArgs
  transactionNotification: QueryTransactionNotificationArgs
}

/** Query 已实现缓存键的字段名（QueryArgsByField 的 key） */
export type SupportedQueryField = keyof QueryArgsByField

/** Query 已实现缓存键的字段名列表（与 QueryArgsByField 一致，供 resolveFieldCache 等做同步校验） */
export const SUPPORTED_QUERY_FIELD_KEYS: readonly SupportedQueryField[] = [
  'isV3SubgraphStale',
  'historicalProtocolVolume',
  'dailyProtocolTvl',
  'exploreStats',
  'topV3Pools',
  'topV4Pools',
  'v3Pool',
  'v4Pool',
  'v3PoolsForTokenPair',
  'v4PoolsForTokenPair',
  'v3Transactions',
  'v4Transactions',
  'topV2Pairs',
  'v2Pair',
  'v2Transactions',
  'convert',
  'tokens',
  'token',
  'tokenProjects',
  'searchTokens',
  'portfolios',
  'topTokens',
  'topCollections',
  'nftAssets',
  'nftCollections',
  'nftBalances',
  'nftRoute',
  'nftActivity',
  'nftCollectionBalances',
  'transactionNotification',
] as const

/**
 * Query 缓存键参数：field 取自 SupportedQueryField，args 取自 QueryArgsByField[field]
 */
export type QueryCacheKeyParams<K extends SupportedQueryField = SupportedQueryField> = {
  field: K
} & QueryArgsByField[K]

/**
 * Query 缓存键参数联合类型（与 graphql.queries 的 Query 各字段一一对应）
 */
export type QueryCacheKeyParamsUnion = {
  [K in SupportedQueryField]: QueryCacheKeyParams<K>
}[SupportedQueryField]

/**
 * Subscription 根类型（graphql.queries）的字段名，用于缓存键分发
 * 与 schema: type Subscription { onAssetActivity(subscriptionId: ID!, addresses: [String!]!): AssetActivity } 一致，无别名
 */
export type SubscriptionField = Exclude<keyof Subscription, '__typename'>

/**
 * Subscription 各字段对应的 Args 类型（graphql.queries），与 schema.ts 的 Subscription 类型一一对应，无别名
 */
export type SubscriptionArgsByField = {
  onAssetActivity: SubscriptionOnAssetActivityArgs
}

/**
 * Subscription 缓存键参数：field 取自 SubscriptionField，args 取自 SubscriptionArgsByField[field]
 */
export type SubscriptionCacheKeyParams<K extends SubscriptionField = SubscriptionField> = {
  field: K
} & SubscriptionArgsByField[K]

/**
 * Subscription 缓存键参数联合类型（与 graphql.queries 的 Subscription 各字段一一对应）
 */
export type SubscriptionCacheKeyParamsUnion = {
  [K in SubscriptionField]: SubscriptionCacheKeyParams<K>
}[SubscriptionField]

/** Subscription 已实现缓存键的字段名（SubscriptionArgsByField 的 key） */
export type SupportedSubscriptionField = keyof SubscriptionArgsByField

/** Subscription 已实现缓存键的字段名列表（与 SubscriptionArgsByField 一致，供 resolveFieldCache 等做同步校验） */
export const SUPPORTED_SUBSCRIPTION_FIELD_KEYS: readonly SupportedSubscriptionField[] = [
  'onAssetActivity',
] as const

/**
 * 订阅解析器相关类型（graphql.queries），与 schema.ts 一致，供 resolver 层使用
 * SubscriptionSubscribeFn, SubscriptionResolveFn, SubscriptionObject, SubscriptionSubscriberObject 为 resolver 签名
 */
export type SubscriptionResolverTypes = {
  SubscribeFn: SubscriptionSubscribeFn<unknown, unknown, unknown, SubscriptionOnAssetActivityArgs>
  ResolveFn: SubscriptionResolveFn<unknown, unknown, unknown, SubscriptionOnAssetActivityArgs>
  Object: SubscriptionObject<
    unknown,
    'onAssetActivity',
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
  SubscriberObject: SubscriptionSubscriberObject<
    unknown,
    'onAssetActivity',
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
}

/** @defer 指令参数类型（graphql.queries），与 schema 一致 */
export type DeferDirectiveArgsRef = DeferDirectiveArgs

/**
 * Cache Key Builder Class
 * 统一的缓存键生成器
 */
export class CacheKeyBuilder {
  /**
   * 规范化链名称，确保缓存键一致性
   * 将链名称转换为大写，与 GraphQL schema 中的 enum Chain 值一致
   *
   * ✅ 完全匹配 schema.ts 中的 enum Chain 定义
   * Fully matches enum Chain definition in schema.ts
   *
   * Schema 定义: enum Chain { ARBITRUM, AVALANCHE, ETHEREUM, ... }
   * 返回值格式: "ARBITRUM", "AVALANCHE", "ETHEREUM", ... (UPPER_SNAKE_CASE)
   *
   * ✅ 公开方法，供外部使用（如构建 chain 缓存键）
   * Public method for external use (e.g., building chain cache keys)
   *
   * @param chain - Chain 枚举值（对应 schema 中的 enum Chain）
   * @returns 规范化的链名称（UPPER_SNAKE_CASE，与 schema 中的 enum Chain 值一致）
   * @throws {Error} 如果 chain 为空或无效
   */
  /**
   * Parse `projectId` / TokenProject.id (`CHAIN:ADDRESS` or `chainId:address`, optional `layer3:` prefix)
   * into GraphQL Chain enum + address. Coerce at this cache-key boundary only — never pass raw "1" to getChainId.
   */
  private static parseProjectIdChainAddress(
    projectId: string,
  ): { chain: Chain; address: string } | null {
    const trimmed = String(projectId).trim()
    if (!trimmed.includes(':')) {
      return null
    }
    const parts = trimmed.split(':')
    if (parts.length < 2) {
      return null
    }
    let rawChain = parts[0]
    let address = parts.slice(1).join(':')
    if (parts.length >= 3 && rawChain?.toLowerCase() === 'layer3') {
      rawChain = parts[1]
      address = parts.slice(2).join(':')
    }
    const chain = resolveGraphqlChainFromTokenFields(rawChain)
    if (!chain) {
      return null
    }
    return { chain, address }
  }

  static normalizeChain(chain: Chain): string {
    if (chain == null || chain === ('' as Chain)) {
      throw new Error('CacheKeyBuilder.normalizeChain: chain is required (Schema: chain: Chain!)')
    }
    // Cache keys may receive chainId-in-chain (1 / "1") from local/project ids — coerce to GraphQL Chain.
    const resolved = resolveGraphqlChainFromTokenFields(chain)
    if (resolved) {
      return resolved
    }
    // ✅ Chain 枚举的值已经是 UPPER_SNAKE_CASE 格式（如 'ARBITRUM', 'ETHEREUM'）
    const chainStr = typeof chain === 'string' ? chain : String(chain)
    return chainStr.toUpperCase()
  }

  /**
   * 生成 Token 基础信息缓存键（CacheLayer.LAYER1）
   * 格式: token:chain:address
   *
   * 对应 GraphQL schema: token(chain: Chain!, address: String): Token
   *
   * ⚠️ IMPORTANT: 完全匹配 schema 定义
   * - chain: Chain! (必需)
   * - address: String (可选，原生代币可能为 null/undefined)
   *
   * ✅ 规范化链名称和地址，确保缓存键一致性：
   * - 链名称转换为大写（如 'Ethereum' -> 'ETHEREUM'）
   * - 地址转换为小写（如 '0xABC...' -> '0xabc...'）
   *
   * 🎯 缓存键对齐原生语义（与 tokenProject / addressForGraphQLCacheKey 一致）：
   * - null/undefined/'' / NATIVE / DEFAULT_NATIVE_ADDRESS / 链原生占位 → 空地址段
   * - 非原生地址仅做大小写规范化（EVM 小写；Solana 保 trim）
   * - 不把原生键写成 DEFAULT_NATIVE_ADDRESS，以便预热与前端 address:null 共用 Token:CHAIN:
   *
   * 📌 缓存值约定：存入此键的 Token 对象必须包含 id（格式 "chain:address"）、chain、address，
   * 否则 Token.project / Token.feeData / Token.protectionInfo 等子解析器会报 missing required fields。
   *
   * ⚠️ 参数名称与类型必须与 packages/uniswap fragments.ts 的 TokenQueryVariables 完全一致
   *
   * @param params - 与 TokenQueryVariables 对齐：chain, address（原生 ETH 为 null）
   */
  static token(params: QueryTokenArgs): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.TOKEN}:${normalizedChain}:${addressForKey}`
  }

  /**
   * GraphQL 缓存键专用：原生代币地址（null/空/DEFAULT_NATIVE_ADDRESS/NATIVE）→ ''，非原生仅做大小写规范化
   * 供 token() / tokenProject 等共用，保证预热与请求键一致
   */
  private static addressForGraphQLCacheKey(chain: Chain, address: Maybe<string>): string {
    if (address == null || (typeof address === 'string' && address.trim() === '')) {
      return ''
    }
    // Coerce chainId-in-chain before currencyFromChainAndAddress → getChainId (enum only).
    const resolved = resolveGraphqlChainFromTokenFields(chain)
    if (!resolved) {
      return address.trim().toLowerCase()
    }
    // Solana 等无 WETH9 的链上 currencyFromChainAndAddress 对原生可能返回 null，再用 isNativeTokenAddress 收拢
    const currency = currencyFromChainAndAddress(resolved, address)
    if (
      (currency !== null && isNativeCurrency(currency)) ||
      isNativeTokenAddress(address, resolved)
    ) {
      return ''
    }
    return resolved === Chain.Solana ? address.trim() : address.trim().toLowerCase()
  }

  /**
   * 生成 TokenProject 缓存键（CacheLayer.LAYER1）
   *
   * 对应 GraphQL schema: type TokenProject { id: ID!, ... }
   *
   * 格式: tokenProject:CHAIN:ADDRESS 或 tokenProject:projectId
   *
   * ⚠️ IMPORTANT: 完全匹配 schema.ts (1001-1016) 中的 TokenProject 类型定义
   * - Schema: type TokenProject { id: ID!, name: String, tokens: [Token!]!, ... }
   * - TokenProject 类型本身没有参数，缓存键基于 id 字段构建
   * - id 格式: "CHAIN:ADDRESS"（对应 IContract 接口）
   *
   * 🎯 缓存键镜像请求参数（与 token() 一致）：原生代币用空地址，不转换为 DEFAULT_NATIVE_ADDRESS
   * - address 为 null/undefined/'' 或 DEFAULT_NATIVE_ADDRESS/NATIVE 时保持空
   * - 非空非原生地址仅做大小写规范化
   *
   * @param params - TokenProject 缓存键参数（完全匹配 TokenProjectCacheKeyParams 接口）
   * @returns 缓存键字符串
   * @throws {Error} 如果既没有提供 projectId 也没有提供 chain
   */
  static tokenProject(params: TokenProjectCacheKeyParams): string {
    // ✅ 从接口中提取参数（只包含 schema 中存在的字段）
    const { projectId, chain, address } = params

    // ✅ 构建缓存键：必须提供 projectId 或 chain（address 可选，原生时为 ''）
    if (projectId) {
      // projectId may be "ETHEREUM:0x…" or legacy "1:0x…" — coerce at this boundary
      const parsed = CacheKeyBuilder.parseProjectIdChainAddress(projectId)
      if (parsed) {
        const normalizedChain = CacheKeyBuilder.normalizeChain(parsed.chain)
        const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(
          parsed.chain,
          parsed.address,
        )
        return `${CacheKeyTypeEnum.TOKEN_PROJECT}:${normalizedChain}:${addressForKey}`
      }
      return `${CacheKeyTypeEnum.TOKEN_PROJECT}:${projectId}`
    } else if (chain) {
      const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
      const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
      return `${CacheKeyTypeEnum.TOKEN_PROJECT}:${normalizedChain}:${addressForKey}`
    } else {
      throw new Error('tokenProject requires either projectId or chain')
    }
  }

  /**
   * 生成 Native Token Project 缓存键（CacheLayer.LAYER1）
   * 格式: nativeTokenProject:chain:address
   */

  /**
   * 生成 TokenProject 下的 Tokens 列表缓存键（CacheLayer.LAYER2）
   *
   * 对应 GraphQL schema: type TokenProject { tokens: [Token!]! }
   *
   * 格式: Token:tokens:CHAIN:ADDRESS 或 Token:tokens:projectId
   *
   * 🎯 缓存键镜像请求参数（与 tokenProject 一致）：原生代币用空地址，不转换为 DEFAULT_NATIVE_ADDRESS
   *
   * @param params - TokenProjectTokens 缓存键参数（完全匹配 TokenProjectTokensCacheKeyParams 接口）
   * @returns 缓存键字符串
   * @throws {Error} 如果既没有提供 projectId 也没有提供 (chain 和 address)
   */
  static tokenProjectTokens(params: TokenProjectTokensCacheKeyParams): string {
    const { projectId, chain, address, chainOnly } = params

    // ✅ 构建缓存键：基于 TokenProject 的标识（GraphQL 约定：原生→空地址）
    if (chainOnly && chain) {
      const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
      return `${CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS}:tokens:${normalizedChain}`
    } else if (projectId) {
      // projectId 格式 "CHAIN:ADDRESS" 或 legacy "1:ADDRESS"：解析后对原生用空地址
      const parsed = CacheKeyBuilder.parseProjectIdChainAddress(projectId)
      if (parsed) {
        const normalizedChain = CacheKeyBuilder.normalizeChain(parsed.chain)
        const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(
          parsed.chain,
          parsed.address,
        )
        return `${CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS}:tokens:${normalizedChain}:${addressForKey}`
      }
      return `${CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS}:tokens:${projectId}`
    } else if (chain) {
      const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
      const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
      return `${CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS}:tokens:${normalizedChain}:${addressForKey}`
    } else {
      throw new Error('tokenProjectTokens requires either projectId or chain')
    }
  }

  /**
   * 生成 TokenProject Markets 缓存键（CacheLayer.LAYER2）
   *
   * 对应 GraphQL schema: type TokenProject { markets(currencies: [Currency!]!): [TokenProjectMarket] }
   *
   * 格式: tokenProjectMarkets:CHAIN:ADDRESS:currencies:USD,ETH 或 tokenProjectMarkets:projectId:currencies:USD,ETH
   *
   * ⚠️ IMPORTANT: 完全匹配 schema.ts (1015) markets(currencies: [Currency!]!): [TokenProjectMarket] 字段
   * - Schema 定义: markets(currencies: [Currency!]!): [TokenProjectMarket]
   * - currencies 是必需的 [Currency!]!，非空数组，每个元素都是非空的 Currency
   * - TokenProjectMarket 类型: type TokenProjectMarket { id: ID!, tokenProject: TokenProject!, currency: Currency!, ... }
   *
   * ✅ 缓存键基于 TokenProject 的标识（projectId 或 chain:address）和排序后的 currencies 列表
   * ✅ 排序确保无论 currencies 参数的顺序如何，缓存键都一致
   * ✅ 例如：[USD, ETH] 和 [ETH, USD] 会生成相同的缓存键
   *
   * @param params - TokenProjectMarkets 缓存键参数（完全匹配 TokenProjectMarketsCacheKeyParams 接口）
   * @returns 缓存键字符串
   * @throws {Error} 如果既没有提供 projectId 也没有提供 (chain 和 address)，或 currencies 为空
   */
  static tokenProjectMarkets(params: TokenProjectMarketsCacheKeyParams): string {
    const { projectId, chain, address, currencies } = params

    // ✅ 验证 currencies 参数（Schema 要求: [Currency!]!）
    if (!currencies || !Array.isArray(currencies) || currencies.length === 0) {
      throw new Error('tokenProjectMarkets requires non-empty currencies array')
    }

    // ✅ 排序 currencies 确保缓存键一致性（无论参数顺序如何）
    const sortedCurrencies = [...currencies].sort().join(',')

    // ✅ 构建缓存键：基于 TokenProject 的标识（GraphQL 约定：原生→空地址）
    if (projectId) {
      const parsed = CacheKeyBuilder.parseProjectIdChainAddress(projectId)
      if (parsed) {
        const normalizedChain = CacheKeyBuilder.normalizeChain(parsed.chain)
        const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(
          parsed.chain,
          parsed.address,
        )
        return `tokenProjectMarkets:${normalizedChain}:${addressForKey}:currencies:${sortedCurrencies}`
      }
      return `tokenProjectMarkets:${projectId}:currencies:${sortedCurrencies}`
    } else if (chain) {
      const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
      const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
      return `tokenProjectMarkets:${normalizedChain}:${addressForKey}:currencies:${sortedCurrencies}`
    } else {
      throw new Error('tokenProjectMarkets requires either projectId or chain')
    }
  }

  /**
   * 生成 Top V3 Pools 缓存键（CacheLayer.LAYER2）
   * 格式: topV3Pools:chain:first:10
   */
  static topV3Pools(params: QueryTopV3PoolsArgs): string {
    const { chain, first, tvlCursor, tokenFilter } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [CacheKeyTypeEnum.TOP_V3_POOLS, normalizedChain, `first:${first}`]
    if (tvlCursor !== null && tvlCursor !== undefined) {
      parts.push(`tvlCursor:${tvlCursor}`)
    }
    if (tokenFilter) {
      parts.push(`tokenFilter:${tokenFilter}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Top V2 Pairs 缓存键（CacheLayer.LAYER2）
   * 格式: topV2Pairs:chain:first:10:tvlCursor:1000000:tokenFilter:0x...
   *
   * 对应 GraphQL schema: topV2Pairs(chain: Chain!, first: Int!, tvlCursor: Float, tokenFilter: String): [V2Pair!]
   * 确保缓存键只包含 schema 中定义的参数，以保持缓存一致性
   *
   * ⚠️ 注意：只使用 schema 中定义的参数（chain, first, tvlCursor, tokenFilter）
   * 不使用 PoolListCacheKeyParams 中的 skip, orderBy, orderDirection（这些不在 schema 中）
   */
  static topV2Pairs(params: QueryTopV2PairsArgs): string {
    const { chain, first = 10, tvlCursor, tokenFilter } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [CacheKeyTypeEnum.TOP_V2_PAIRS, normalizedChain, `first:${first}`]
    // ✅ 只包含 schema 中定义的参数
    if (tvlCursor !== null && tvlCursor !== undefined) {
      parts.push(`tvlCursor:${tvlCursor}`)
    }
    if (tokenFilter) {
      parts.push(`tokenFilter:${tokenFilter}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Top V4 Pools 缓存键（CacheLayer.LAYER2）
   * 格式: topV4Pools:chain:first:10:tvlCursor:1000000:tokenFilter:0x...
   *
   * 对应 GraphQL schema: topV4Pools(chain: Chain!, first: Int!, tvlCursor: Float, tokenFilter: String): [V4Pool!]
   * 确保缓存键包含所有查询参数，以保持缓存一致性
   */
  static topV4Pools(params: QueryTopV4PoolsArgs): string {
    const { chain, first, tvlCursor, tokenFilter } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [CacheKeyTypeEnum.TOP_V4_POOLS, normalizedChain, `first:${first}`]
    if (tvlCursor !== null && tvlCursor !== undefined) {
      parts.push(`tvlCursor:${tvlCursor}`)
    }
    if (tokenFilter) {
      parts.push(`tokenFilter:${tokenFilter}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V2 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v2Transactions:chain:first:25[:timestampCursor:...][:orderBy:...][:asc:...]
   * orderBy/asc 影响排序结果，需纳入缓存键
   */
  static v2Transactions(
    params: QueryV2TransactionsArgs & { orderBy?: string; asc?: boolean },
  ): string {
    const { chain, first, timestampCursor, orderBy, asc } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [`${CacheKeyTypeEnum.V2_TRANSACTIONS}:${normalizedChain}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V3 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v3Transactions:chain:first:25[:timestampCursor:...][:orderBy:...][:asc:...]
   */
  static v3Transactions(
    params: QueryV3TransactionsArgs & { orderBy?: string; asc?: boolean },
  ): string {
    const { chain, first, timestampCursor, orderBy, asc } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [`${CacheKeyTypeEnum.V3_TRANSACTIONS}:${normalizedChain}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V4 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v4Transactions:chain:first:25[:timestampCursor:...][:orderBy:...][:asc:...]
   */
  static v4Transactions(
    params: QueryV4TransactionsArgs & { orderBy?: string; asc?: boolean },
  ): string {
    const { chain, first, timestampCursor, orderBy, asc } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = [`${CacheKeyTypeEnum.V4_TRANSACTIONS}:${normalizedChain}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Token V4 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v4Transactions:chain:address:first:25[:timestampCursor:...]
   * 用于 Token.v4Transactions 字段的专用缓存
   * 参数顺序与 GraphQL schema 一致: Token { v4Transactions(first: Int!, timestampCursor: Int): [PoolTransaction] }
   * 按实际请求解析：chain/address 来自父 Token（请求体），first/timestampCursor 来自字段参数；原生代币 address 为空
   */
  static tokenV4Transactions(params: TokenV4TransactionsCacheKeyParams): string {
    const { chain, address, first, timestampCursor, orderBy, asc, after } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [
      `${CacheKeyTypeEnum.V4_TRANSACTIONS}:${normalizedChain}:${addressForKey}:first:${first}`,
    ]
    if (timestampCursor !== undefined) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Token V3 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v3Transactions:chain:address:first:25[:timestampCursor:...]
   * 用于 Token.v3Transactions 字段的专用缓存
   * 按实际请求解析：chain/address 来自父 Token，first/timestampCursor 来自字段参数；原生代币 address 为空
   */
  static tokenV3Transactions(params: TokenV3TransactionsCacheKeyParams): string {
    const { chain, address, first, timestampCursor, orderBy, asc, after } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [
      `${CacheKeyTypeEnum.V3_TRANSACTIONS}:${normalizedChain}:${addressForKey}:first:${first}`,
    ]
    if (timestampCursor !== undefined) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Token V2 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: v2Transactions:chain:address:first:25[:timestampCursor:...]
   * 用于 Token.v2Transactions 字段的专用缓存
   * 按实际请求解析：chain/address 来自父 Token，first/timestampCursor 来自字段参数；原生代币 address 为空
   */
  static tokenV2Transactions(params: TokenV2TransactionsCacheKeyParams): string {
    const { chain, address, first, timestampCursor, orderBy, asc, after } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [
      `${CacheKeyTypeEnum.V2_TRANSACTIONS}:${normalizedChain}:${addressForKey}:first:${first}`,
    ]
    if (timestampCursor !== undefined) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined && asc !== null) {
      parts.push(`asc:${asc}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Top Tokens 缓存键（CacheLayer.LAYER2）
   * 格式: topTokens:chain:page:1:pageSize:100:orderBy:POPULARITY
   *
   * 对应 GraphQL schema: topTokens(chain: Chain, page: Int, pageSize: Int, orderBy: TokenSortableField): [Token]
   * 确保缓存键包含所有查询参数，以保持缓存一致性
   */
  static topTokens(params: QueryTopTokensArgs): string {
    const { chain, page = 1, pageSize = 100, orderBy = 'POPULARITY' } = params
    if (!chain) {
      throw new Error('topTokens: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    // ✅ 确保 orderBy 是字符串格式（支持 TokenSortableField 枚举值）
    // TokenSortableField 枚举值：'TOTAL_VALUE_LOCKED', 'MARKET_CAP', 'VOLUME', 'POPULARITY'
    // 如果传入的是枚举值，需要转换为字符串（枚举值本身就是字符串）
    const normalizedOrderBy =
      typeof orderBy === 'string'
        ? orderBy.toUpperCase() // 统一转换为大写，确保缓存键一致性
        : String(orderBy).toUpperCase()
    return `${CacheKeyTypeEnum.TOP_TOKENS}:${normalizedChain}:page:${page}:pageSize:${pageSize}:orderBy:${normalizedOrderBy}`
  }

  /**
   * 生成 Token Market 数据缓存键（CacheLayer.LAYER3 - Redis）
   * 格式: TokenMarket:layer3:chain:address:currency:USD 或 :currency:ETH
   * 与 resolveFieldCache Token.market 及 resolver get/set 使用同一键；日志中 "Cache SET: TokenMarket:layer3:..." 即此键。
   * market(currency: ETH) → :currency:ETH；未传或 USD → :currency:USD
   * 原生代币遵循 GraphQL 约定：address 为空
   */
  static tokenMarket(params: TokenMarketCacheKeyParams): string {
    const { chain, address, currency } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const currencyStr = currency ? String(currency) : 'USD'
    return `${CacheKeyTypeEnum.TOKEN_MARKET}:layer3:${normalizedChain}:${addressForKey}:currency:${currencyStr}`
  }

  /**
   * 生成 Token Fee Data 缓存键（CacheLayer.LAYER3 - Redis）
   * 格式: tokenFeeData:layer3:chain:address
   * 原生代币遵循 GraphQL 约定：address 为空
   */
  static tokenFeeData(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.TOKEN_FEE_DATA}:layer3:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 Token Protection Info 缓存键（CacheLayer.LAYER3）
   * 格式: tokenProtectionInfo:layer3:chain:address
   * 用于 Token.protectionInfo 字段的专用缓存
   * 原生代币遵循 GraphQL 约定：address 为空
   */
  static tokenProtectionInfo(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.TOKEN_PROTECTION_INFO}:layer3:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 Token Price 缓存键（CacheLayer.LAYER3 - Redis）
   * 格式: price:layer3:chain:address:USD
   * 原生代币遵循 GraphQL 约定：address 为空
   */
  static tokenPrice(params: TokenMarketCacheKeyParams & { currency?: string }): string {
    const { chain, address, currency } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.TOKEN_PRICE}:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}`
  }

  /**
   * 生成 Token Price History 缓存键（CacheLayer.LAYER3 - Redis）
   * 格式: priceHistory:layer3:chain:address:USD:duration[:maxLength]
   * Schema: TokenMarket { priceHistory(duration: HistoryDuration!, maxLength: Int): [TimestampedAmount] }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenPriceHistory(
    params: TokenMarketCacheKeyParams & {
      duration?: string
      currency?: string
      maxLength?: number
    },
  ): string {
    const { chain, address, currency, duration = 'DAY', maxLength } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const base = `${CacheKeyTypeEnum.TOKEN_PRICE_HISTORY}:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${duration}`
    return maxLength !== undefined ? `${base}:maxLength:${maxLength}` : base
  }

  /**
   * 生成 TokenMarket.historicalTvl 缓存键
   * Schema: TokenMarket { historicalTvl(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketHistoricalTvlArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketHistoricalTvl(
    params: TokenMarketCacheKeyParams & TokenMarketHistoricalTvlArgs,
  ): string {
    const { chain, address, currency, duration } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenMarketHistoricalTvl:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
  }

  /**
   * 生成 TokenMarket.historicalVolume 缓存键
   * Schema: TokenMarket { historicalVolume(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketHistoricalVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketHistoricalVolume(
    params: TokenMarketCacheKeyParams & TokenMarketHistoricalVolumeArgs,
  ): string {
    const { chain, address, currency, duration } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenMarketHistoricalVolume:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
  }

  /**
   * 生成 TokenMarket.ohlc 缓存键
   * Schema: TokenMarket { ohlc(duration: HistoryDuration!): [TimestampedOhlc] }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketOhlcArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketOhlc(params: TokenMarketCacheKeyParams & TokenMarketOhlcArgs): string {
    const { chain, address, currency, duration } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenMarketOhlc:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
  }

  /**
   * 生成 TokenMarket.priceHighLow 缓存键
   * Schema: TokenMarket { priceHighLow(duration: HistoryDuration!, highLow: HighLow!): Amount }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketPriceHighLowArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketPriceHighLow(
    params: TokenMarketCacheKeyParams & TokenMarketPriceHighLowArgs,
  ): string {
    const { chain, address, currency, duration, highLow } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    const highLowStr = typeof highLow === 'string' ? highLow : String(highLow)
    return `tokenMarketPriceHighLow:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}:${highLowStr}`
  }

  /**
   * 生成 TokenMarket.priceHistory 缓存键
   * Schema: TokenMarket { priceHistory(duration: HistoryDuration!, maxLength: Int): [TimestampedAmount] }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketPriceHistory(
    params: TokenMarketCacheKeyParams & TokenMarketPriceHistoryArgs,
  ): string {
    const { chain, address, currency, duration, maxLength } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    const base = `tokenMarketPriceHistory:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
    return maxLength !== undefined && maxLength !== null ? `${base}:maxLength:${maxLength}` : base
  }

  /**
   * 生成 TokenMarket.pricePercentChange 缓存键
   * Schema: TokenMarket { pricePercentChange(duration: HistoryDuration!): Amount }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketPricePercentChangeArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketPricePercentChange(
    params: TokenMarketCacheKeyParams & TokenMarketPricePercentChangeArgs,
  ): string {
    const { chain, address, currency, duration } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenMarketPricePercentChange:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
  }

  /**
   * 生成 TokenMarket.volume 缓存键
   * Schema: TokenMarket { volume(duration: HistoryDuration!): Amount }
   * 参数类型：TokenMarketCacheKeyParams & TokenMarketVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenMarketVolume(params: TokenMarketCacheKeyParams & TokenMarketVolumeArgs): string {
    const { chain, address, currency, duration } = params
    const finalCurrency = currency ? String(currency) : 'USD'
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenMarketVolume:layer3:${normalizedChain}:${addressForKey}:${finalCurrency}:${durationStr}`
  }

  /**
   * 生成 TokenProjectMarket.priceHighLow 缓存键
   * Schema: TokenProjectMarket { priceHighLow(duration: HistoryDuration!, highLow: HighLow!): Amount }
   * 原生代币遵循 GraphQL 约定：address 为空
   * 参数类型：TokenProjectMarketCacheKeyParams & TokenProjectMarketPriceHighLowArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenProjectMarketPriceHighLow(
    params: TokenProjectMarketCacheKeyParams & TokenProjectMarketPriceHighLowArgs,
  ): string {
    const { chain, address, projectId, currency, duration, highLow } = params
    const marketPrefix = projectId
      ? projectId
      : chain != null
      ? `${CacheKeyBuilder.normalizeChain(chain)}:${CacheKeyBuilder.addressForGraphQLCacheKey(
          chain,
          address,
        )}`
      : ''
    if (!marketPrefix) {
      throw new Error('tokenProjectMarketPriceHighLow requires projectId or chain')
    }
    const currencyStr = currency ? String(currency) : 'USD'
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    const highLowStr = typeof highLow === 'string' ? highLow : String(highLow)
    return `tokenProjectMarketPriceHighLow:${marketPrefix}:${currencyStr}:${durationStr}:${highLowStr}`
  }

  /**
   * 生成 TokenProjectMarket.priceHistory 缓存键
   * Schema: TokenProjectMarket { priceHistory(duration: HistoryDuration!, maxLength: Int): [TimestampedAmount] }
   * 原生代币遵循 GraphQL 约定：address 为空
   * 参数类型：TokenProjectMarketCacheKeyParams & TokenProjectMarketPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenProjectMarketPriceHistory(
    params: TokenProjectMarketCacheKeyParams & TokenProjectMarketPriceHistoryArgs,
  ): string {
    const { chain, address, projectId, currency, duration, maxLength } = params
    const marketPrefix = projectId
      ? projectId
      : chain != null
      ? `${CacheKeyBuilder.normalizeChain(chain)}:${CacheKeyBuilder.addressForGraphQLCacheKey(
          chain,
          address,
        )}`
      : ''
    if (!marketPrefix) {
      throw new Error('tokenProjectMarketPriceHistory requires projectId or chain')
    }
    const currencyStr = currency ? String(currency) : 'USD'
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    const base = `tokenProjectMarketPriceHistory:${marketPrefix}:${currencyStr}:${durationStr}`
    return maxLength !== undefined && maxLength !== null ? `${base}:maxLength:${maxLength}` : base
  }

  /**
   * 生成 TokenProjectMarket.pricePercentChange 缓存键
   * Schema: TokenProjectMarket { pricePercentChange(duration: HistoryDuration!): Amount }
   * 参数类型：TokenProjectMarketCacheKeyParams & TokenProjectMarketPricePercentChangeArgs（与 graphql.queries、schema.ts 一致）
   */
  static tokenProjectMarketPricePercentChange(
    params: TokenProjectMarketCacheKeyParams & TokenProjectMarketPricePercentChangeArgs,
  ): string {
    const { chain, address, projectId, currency, duration } = params
    const marketPrefix = projectId
      ? projectId
      : chain != null
      ? `${CacheKeyBuilder.normalizeChain(chain)}:${CacheKeyBuilder.addressForGraphQLCacheKey(
          chain,
          address,
        )}`
      : ''
    if (!marketPrefix) {
      throw new Error('tokenProjectMarketPricePercentChange requires projectId or chain')
    }
    const currencyStr = currency ? String(currency) : 'USD'
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `tokenProjectMarketPricePercentChange:${marketPrefix}:${currencyStr}:${durationStr}`
  }

  /**
   * 生成 V4 Rewards Campaign 缓存键（CacheLayer.LAYER2）
   * 格式: v4RewardsCampaign:chain:poolId
   */
  static v4RewardsCampaign(chain: Chain, poolId: string): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `${CacheKeyTypeEnum.V4_REWARDS_CAMPAIGN}:${normalizedChain}:${poolId}`
  }

  /**
   * 生成 Currency 缓存键（CacheLayer.LAYER2）
   * 格式: Ethereum 原生 → currency:ETH（与 CURRENCY_ETH_BUNDLE_KEY / getBundle 一致）；其他 → currency:chain:address
   */
  static currency(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const isEmpty = !address || address.trim() === ''
    const currency = isEmpty ? null : currencyFromChainAndAddress(chain, address)
    const isEmptyOrNative = isEmpty || (currency !== null && isNativeCurrency(currency))
    if (chain === Chain.Ethereum && isEmptyOrNative) {
      return CURRENCY_ETH_BUNDLE_KEY
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `currency:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 Exchange Rate 缓存键（CacheLayer.LAYER2）
   * 格式: exchangeRate:fromCurrency:toCurrency
   * 用于货币汇率转换缓存
   */
  static exchangeRate(params: { fromCurrency: string; toCurrency: string }): string {
    const { fromCurrency, toCurrency } = params
    // 规范化货币代码为大写，确保一致性
    const normalizedFrom = fromCurrency.toUpperCase()
    const normalizedTo = toCurrency.toUpperCase()
    return `${CacheKeyTypeEnum.EXCHANGE_RATE}:${normalizedFrom}:${normalizedTo}`
  }

  /**
   * 生成 Tokens 列表缓存键（CacheLayer.LAYER2）
   * 格式: tokens:chain
   */

  /**
   * 生成 Swappable Tokens 缓存键（CacheLayer.LAYER2）
   * 格式: swappableTokens:chain:first:10:skip:0
   */
  static swappableTokens(params: { chain: Chain; first?: number; skip?: number }): string {
    const { chain, first = 100, skip = 0 } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `${SWAPPABLE_TOKENS_KEY_PREFIX}:${normalizedChain}:first:${first}:skip:${skip}`
  }

  /**
   * Swappable Tokens 缓存键（与前端 React Query key 一致）
   * 前端 key: [TradingApi, path, { tokenIn, tokenInChainId }]
   * 后端 key: swappableTokens:tokenInChainId:tokenIn（与 CacheTTL、CacheCleanupManager 前缀一致）
   */
  static swappableTokensByRequest(params: { tokenIn: string; tokenInChainId: number }): string {
    const tokenIn = (params.tokenIn ?? '').trim().toLowerCase()
    return `${SWAPPABLE_TOKENS_KEY_PREFIX}:${params.tokenInChainId}:${tokenIn}`
  }

  /**
   * @deprecated 使用 swappableTokensByRequest({ tokenIn, tokenInChainId }) 与前端一致
   */
  static swappableTokensNative(chain: Chain): string {
    const chainId = getChainId(chain)
    const nativeAddress = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
    return CacheKeyBuilder.swappableTokensByRequest({
      tokenIn: nativeAddress,
      tokenInChainId: chainId,
    })
  }

  /**
   * 生成 Tokenlist 缓存键（CacheLayer.LAYER2）
   * 格式: tokenlist:chain
   */
  static tokenlist(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.TOKENLIST}:${normalizedChain}`
  }

  /**
   * 生成 Pools 列表缓存键（CacheLayer.LAYER2）
   * 格式: pools:chain
   */
  static pools(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.POOLS}:${normalizedChain}`
  }

  /**
   * 生成 Pool Data 缓存键（CacheLayer.LAYER2）
   * 格式: poolData:chain:address
   */
  static poolData(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.POOL_DATA}:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 Meta Token 缓存键（与 apps/web/functions/utils/cache.ts 对应）
   * 格式: meta:token:NETWORK:address
   */
  static metaToken(network: string, address: string): string {
    const n = network.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
    const a = (address || '').toLowerCase()
    return `${CacheKeyTypeEnum.META_TOKEN}:${n}:${a}`
  }

  /**
   * 生成 Meta Pool 缓存键（与 apps/web/functions/utils/cache.ts 对应）
   * 格式: meta:pool:NETWORK:address
   */
  static metaPool(network: string, address: string): string {
    const n = network.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
    const a = (address || '').toLowerCase()
    return `${CacheKeyTypeEnum.META_POOL}:${n}:${a}`
  }

  /**
   * 生成 Transactions 缓存键（CacheLayer.LAYER2）
   * 格式: transactions:chain
   */
  static transactions(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.TRANSACTIONS}:${normalizedChain}`
  }

  /**
   * 生成 Fee Data 缓存键（CacheLayer.LAYER3）
   * 格式: feeData:chain:address
   */
  static feeData(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.FEE_DATA}:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 NFT Collections 缓存键（CacheLayer.LAYER2）
   * 格式: nftCollections:chain[:addresses:...][:nameQuery:...][:after:...][:first:...]
   * 参数顺序与 GraphQL schema 完全一致: nftCollections(chain: Chain, filter: NftCollectionsFilterInput, after: String, first: Int)
   *
   * @param params - 缓存键参数，完全匹配 GraphQL schema 参数
   * @param params.chain - Chain 类型（必需）
   * @param params.filter - NftCollectionsFilterInput（可选，包含 addresses 和 nameQuery）
   * @param params.after - String 类型的分页游标（可选）
   * @param params.first - Int 类型的每页数量（可选）
   */
  static nftCollections(params: QueryNftCollectionsArgs): string {
    const { chain, filter, after, first } = params
    if (!chain) {
      throw new Error('nftCollections: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts: string[] = [CacheKeyTypeEnum.NFT_COLLECTIONS, normalizedChain]
    if (filter) {
      if (filter.addresses && filter.addresses.length > 0) {
        parts.push(`addresses:${filter.addresses.sort().join(',')}`)
      }
      if (filter.nameQuery) {
        parts.push(`nameQuery:${filter.nameQuery}`)
      }
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 Top Collections 缓存键（CacheLayer.LAYER2）
   * Schema: topCollections(chains: [Chain!], orderBy: CollectionSortableField, duration: HistoryDuration, after: String, first: Int, cursor: String, limit: Int): NftCollectionConnection
   * 参数类型：QueryTopCollectionsArgs（与 graphql.queries、schema.ts 一致）
   */
  static topCollections(params: QueryTopCollectionsArgs): string {
    const { chains, orderBy, duration, after, first, cursor, limit } = params
    const parts: string[] = ['topCollections']
    if (chains && chains.length > 0) {
      const sortedChains = [...chains]
        .map((c) => CacheKeyBuilder.normalizeChain(c))
        .sort()
        .join(',')
      parts.push(`chains:${sortedChains}`)
    }
    if (orderBy !== undefined && orderBy !== null) {
      parts.push(`orderBy:${String(orderBy)}`)
    }
    if (duration !== undefined && duration !== null) {
      parts.push(`duration:${String(duration)}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    if (cursor) {
      parts.push(`cursor:${cursor}`)
    }
    if (limit !== undefined) {
      parts.push(`limit:${limit}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NFTs 缓存键（CacheLayer.LAYER2）
   * 格式: nfts:chain
   */
  static nfts(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.NFTS}:${normalizedChain}`
  }

  /**
   * 生成 Rewards 缓存键（CacheLayer.LAYER2）
   * 格式: rewards:chain
   */
  static rewards(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.REWARDS}:${normalizedChain}`
  }

  /**
   * 生成 Protection Info 缓存键（CacheLayer.LAYER2）
   * 格式: protectionInfo:chain:address
   */
  static protectionInfo(params: { chain: Chain; address: string }): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `${CacheKeyTypeEnum.PROTECTION_INFO}:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 Protocol Volume 缓存键（CacheLayer.LAYER2）
   * 格式: protocolVolume:chain:version:duration:currency
   */
  static protocolVolume(params: {
    chain: Chain
    version?: ProtocolVersion | string
    duration?: HistoryDuration | string
    currency?: Currency | string
  }): string {
    const { chain, version = 'V2', duration = 'DAY', currency = 'USD' } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `${CacheKeyTypeEnum.PROTOCOL_VOLUME}:${normalizedChain}:${version}:${duration}:${currency}`
  }

  /**
   * 生成 Historical TVL 缓存键（CacheLayer.LAYER2）
   * 格式: historicalTVL:chain
   */
  static historicalTVL(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.HISTORICAL_TVL}:${normalizedChain}`
  }

  /**
   * 生成 Historical Price 缓存键（CacheLayer.LAYER2）
   * 格式: historicalPrice:chain
   */
  static historicalPrice(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `${CacheKeyTypeEnum.HISTORICAL_PRICE}:${normalizedChain}`
  }

  /**
   * 生成 Historical Protocol Stats 缓存键（CacheLayer.LAYER2）
   * 格式: historicalProtocolStats:chain
   */
  static historicalProtocolStats(params: { chain: Chain }): string {
    const normalizedChain = CacheKeyBuilder.normalizeChain(params.chain)
    return `historicalProtocolStats:${normalizedChain}`
  }

  /**
   * 生成 V2 Pair 缓存键（CacheLayer.LAYER2）
   * 格式: v2Pair:chain:address
   */
  static v2Pair(params: QueryV2PairArgs): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `v2Pair:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 V2Pair.totalLiquidityPercentChange24h 缓存键
   * Schema: V2Pair { totalLiquidityPercentChange24h: Amount }
   */
  static v2PairTotalLiquidityPercentChange24h(params: V2PairFieldCacheKeyParams): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `v2PairTotalLiquidityPercentChange24h:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 V2Pair.cumulativeVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V2Pair { cumulativeVolume(duration: HistoryDuration!): Amount }
   * 参数类型：V2PairFieldCacheKeyParams & V2PairCumulativeVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v2PairCumulativeVolume(
    params: V2PairFieldCacheKeyParams & V2PairCumulativeVolumeArgs,
  ): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v2PairCumulativeVolume:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V2Pair.historicalVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V2Pair { historicalVolume(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数类型：V2PairFieldCacheKeyParams & V2PairHistoricalVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v2PairHistoricalVolume(
    params: V2PairFieldCacheKeyParams & V2PairHistoricalVolumeArgs,
  ): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v2PairHistoricalVolume:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V2Pair.priceHistory 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V2Pair { priceHistory(duration: HistoryDuration!): [TimestampedPoolPrice] }
   * 参数类型：V2PairFieldCacheKeyParams & V2PairPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static v2PairPriceHistory(params: V2PairFieldCacheKeyParams & V2PairPriceHistoryArgs): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v2PairPriceHistory:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V2Pair.transactions 缓存键（CacheLayer.LAYER2）
   * Schema: V2Pair { transactions(first: Int!, timestampCursor: Int): [PoolTransaction] }
   * 按实际请求解析：chain/address 来自父 V2Pair，first/timestampCursor 来自字段参数
   */
  static v2PairTransactions(params: V2PairFieldCacheKeyParams & V2PairTransactionsArgs): string {
    const { chain, address, first, timestampCursor, orderBy, asc, after } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [`v2PairTransactions:${normalizedChain}:${addressForKey}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    if (orderBy !== undefined && orderBy !== null && String(orderBy) !== '') {
      parts.push(`orderBy:${String(orderBy)}`)
    }
    if (asc === true) {
      parts.push('asc:true')
    }
    if (after !== undefined && after !== null && after !== '') {
      parts.push(`after:${encodeURIComponent(after)}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V3 Pool 缓存键（CacheLayer.LAYER2）
   * 格式: v3Pool:chain:address
   */
  static v3Pool(params: QueryV3PoolArgs): string {
    const { chain, address } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    return `v3Pool:${normalizedChain}:${addressForKey}`
  }

  /**
   * 生成 V3Pool.cumulativeVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V3Pool { cumulativeVolume(duration: HistoryDuration!): Amount }
   * 参数类型：V3PoolFieldCacheKeyParams & V3PoolCumulativeVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v3PoolCumulativeVolume(
    params: V3PoolFieldCacheKeyParams & V3PoolCumulativeVolumeArgs,
  ): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v3PoolCumulativeVolume:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V3Pool.historicalVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V3Pool { historicalVolume(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数类型：V3PoolFieldCacheKeyParams & V3PoolHistoricalVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v3PoolHistoricalVolume(
    params: V3PoolFieldCacheKeyParams & V3PoolHistoricalVolumeArgs,
  ): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v3PoolHistoricalVolume:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V3Pool.priceHistory 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V3Pool { priceHistory(duration: HistoryDuration!): [TimestampedPoolPrice] }
   * 参数类型：V3PoolFieldCacheKeyParams & V3PoolPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static v3PoolPriceHistory(params: V3PoolFieldCacheKeyParams & V3PoolPriceHistoryArgs): string {
    const { chain, address, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v3PoolPriceHistory:${normalizedChain}:${addressForKey}:${durationStr}`
  }

  /**
   * 生成 V3Pool.ticks 缓存键（CacheLayer.LAYER2）
   * Schema: V3Pool { ticks(skip: Int, first: Int): [V3PoolTick] }
   * 参数类型：V3PoolFieldCacheKeyParams & V3PoolTicksArgs（与 graphql.queries、schema.ts 一致）
   */
  static v3PoolTicks(params: V3PoolFieldCacheKeyParams & V3PoolTicksArgs): string {
    const { chain, address, skip, first } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [`v3PoolTicks:${normalizedChain}:${addressForKey}`]
    if (skip !== undefined && skip !== null) {
      parts.push(`skip:${skip}`)
    }
    if (first !== undefined && first !== null) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V3Pool.transactions 缓存键（CacheLayer.LAYER2）
   * Schema: V3Pool { transactions(first: Int!, timestampCursor: Int): [PoolTransaction] }
   * 按实际请求解析：chain/address 来自父 V3Pool，first/timestampCursor 来自字段参数
   */
  static v3PoolTransactions(params: V3PoolFieldCacheKeyParams & V3PoolTransactionsArgs): string {
    const { chain, address, first, timestampCursor } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressForKey = CacheKeyBuilder.addressForGraphQLCacheKey(chain, address)
    const parts = [`v3PoolTransactions:${normalizedChain}:${addressForKey}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V4 Pool 缓存键（CacheLayer.LAYER2）
   * 格式: v4Pool:chain:poolId
   * 参数顺序与 GraphQL schema 一致: v4Pool(chain: Chain!, poolId: String!)
   */
  static v4Pool(params: QueryV4PoolArgs): string {
    const { chain, poolId } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = poolId.toLowerCase()
    return `v4Pool:${normalizedChain}:${normalizedPoolId}`
  }

  /**
   * 生成 V4Pool.cumulativeVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V4Pool { cumulativeVolume(duration: HistoryDuration!): Amount }
   * 参数类型：V4PoolFieldCacheKeyParams & V4PoolCumulativeVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v4PoolCumulativeVolume(
    params: V4PoolFieldCacheKeyParams & V4PoolCumulativeVolumeArgs,
  ): string {
    const { chain, poolId, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = (poolId || '').toLowerCase()
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v4PoolCumulativeVolume:${normalizedChain}:${normalizedPoolId}:${durationStr}`
  }

  /**
   * 生成 V4Pool.historicalVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V4Pool { historicalVolume(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数类型：V4PoolFieldCacheKeyParams & V4PoolHistoricalVolumeArgs（与 graphql.queries、schema.ts 一致）
   */
  static v4PoolHistoricalVolume(
    params: V4PoolFieldCacheKeyParams & V4PoolHistoricalVolumeArgs,
  ): string {
    const { chain, poolId, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = (poolId || '').toLowerCase()
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v4PoolHistoricalVolume:${normalizedChain}:${normalizedPoolId}:${durationStr}`
  }

  /**
   * 生成 V4Pool.priceHistory 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: V4Pool { priceHistory(duration: HistoryDuration!): [TimestampedPoolPrice] }
   * 参数类型：V4PoolFieldCacheKeyParams & V4PoolPriceHistoryArgs（与 graphql.queries、schema.ts 一致）
   */
  static v4PoolPriceHistory(params: V4PoolFieldCacheKeyParams & V4PoolPriceHistoryArgs): string {
    const { chain, poolId, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = (poolId || '').toLowerCase()
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `v4PoolPriceHistory:${normalizedChain}:${normalizedPoolId}:${durationStr}`
  }

  /**
   * 生成 V4Pool.ticks 缓存键（CacheLayer.LAYER2）
   * Schema: V4Pool { ticks(skip: Int, first: Int): [V4PoolTick] }
   * 参数类型：V4PoolFieldCacheKeyParams & V4PoolTicksArgs（与 graphql.queries、schema.ts 一致）
   */
  static v4PoolTicks(params: V4PoolFieldCacheKeyParams & V4PoolTicksArgs): string {
    const { chain, poolId, skip, first } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = (poolId || '').toLowerCase()
    const parts = [`v4PoolTicks:${normalizedChain}:${normalizedPoolId}`]
    if (skip !== undefined && skip !== null) {
      parts.push(`skip:${skip}`)
    }
    if (first !== undefined && first !== null) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V4Pool.transactions 缓存键（CacheLayer.LAYER2）
   * Schema: V4Pool { transactions(first: Int!, timestampCursor: Int): [PoolTransaction] }
   * 按实际请求解析：chain/poolId 来自父 V4Pool，first/timestampCursor 来自字段参数
   */
  static v4PoolTransactions(params: V4PoolFieldCacheKeyParams & V4PoolTransactionsArgs): string {
    const { chain, poolId, first, timestampCursor } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedPoolId = (poolId || '').toLowerCase()
    const parts = [`v4PoolTransactions:${normalizedChain}:${normalizedPoolId}:first:${first}`]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 IPool.cumulativeVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: IPool { cumulativeVolume(duration: HistoryDuration!): Amount }
   * 参数与 graphql.queries IPoolCumulativeVolumeArgs 一致
   */
  static iPoolCumulativeVolume(
    params: IPoolFieldCacheKeyParams & IPoolCumulativeVolumeArgs,
  ): string {
    const { chain, addressOrPoolId, protocolVersion, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedId = (addressOrPoolId || '').trim().toLowerCase()
    const versionStr =
      typeof protocolVersion === 'string' ? protocolVersion : String(protocolVersion)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `iPoolCumulativeVolume:${versionStr}:${normalizedChain}:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 IPool.historicalVolume 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: IPool { historicalVolume(duration: HistoryDuration!): [TimestampedAmount] }
   * 参数与 graphql.queries IPoolHistoricalVolumeArgs 一致
   */
  static iPoolHistoricalVolume(
    params: IPoolFieldCacheKeyParams & IPoolHistoricalVolumeArgs,
  ): string {
    const { chain, addressOrPoolId, protocolVersion, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedId = (addressOrPoolId || '').trim().toLowerCase()
    const versionStr =
      typeof protocolVersion === 'string' ? protocolVersion : String(protocolVersion)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `iPoolHistoricalVolume:${versionStr}:${normalizedChain}:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 IPool.priceHistory 缓存键（CacheLayer.LAYER2/LAYER3）
   * Schema: IPool { priceHistory(duration: HistoryDuration!): [TimestampedPoolPrice] }
   * 参数与 graphql.queries IPoolPriceHistoryArgs 一致
   */
  static iPoolPriceHistory(params: IPoolFieldCacheKeyParams & IPoolPriceHistoryArgs): string {
    const { chain, addressOrPoolId, protocolVersion, duration } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedId = (addressOrPoolId || '').trim().toLowerCase()
    const versionStr =
      typeof protocolVersion === 'string' ? protocolVersion : String(protocolVersion)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    return `iPoolPriceHistory:${versionStr}:${normalizedChain}:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 IPool.transactions 缓存键（CacheLayer.LAYER2）
   * Schema: IPool { transactions(first: Int!, timestampCursor: Int): [PoolTransaction] }
   * 按实际请求解析：chain/addressOrPoolId/protocolVersion 来自父 Pool，first/timestampCursor 来自字段参数
   */
  static iPoolTransactions(params: IPoolFieldCacheKeyParams & IPoolTransactionsArgs): string {
    const { chain, addressOrPoolId, protocolVersion, first, timestampCursor } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedId = (addressOrPoolId || '').trim().toLowerCase()
    const versionStr =
      typeof protocolVersion === 'string' ? protocolVersion : String(protocolVersion)
    const parts = [
      `iPoolTransactions:${versionStr}:${normalizedChain}:${normalizedId}:first:${first}`,
    ]
    if (timestampCursor !== undefined && timestampCursor !== null) {
      parts.push(`timestampCursor:${timestampCursor}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 V3 Pools For Token Pair 缓存键（CacheLayer.LAYER2）
   * 格式: v3PoolsForTokenPair:chain:token0:token1
   */
  static v3PoolsForTokenPair(params: QueryV3PoolsForTokenPairArgs): string {
    const { chain, token0, token1 } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const address0 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token0)
    const address1 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token1)
    const chainId = getChainId(chain)
    const [t0, t1] = AddressValidator.tokenSortsBefore(chainId, address0, chainId, address1)
      ? [address0, address1]
      : [address1, address0]
    return `v3PoolsForTokenPair:${normalizedChain}:${t0}:${t1}`
  }

  /**
   * 生成 V4 Pools For Token Pair 缓存键（CacheLayer.LAYER2）
   * 格式: v4PoolsForTokenPair:chain:token0:token1
   */
  static v4PoolsForTokenPair(params: QueryV4PoolsForTokenPairArgs): string {
    const { chain, token0, token1 } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const address0 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token0)
    const address1 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token1)
    const chainId = getChainId(chain)
    const [t0, t1] = AddressValidator.tokenSortsBefore(chainId, address0, chainId, address1)
      ? [address0, address1]
      : [address1, address0]
    return `v4PoolsForTokenPair:${normalizedChain}:${t0}:${t1}`
  }

  /**
   * 生成 Pools For Pair 缓存键（CacheLayer.LAYER2）
   * 格式: poolsForPair:chain:tokenIn:tokenOut
   */
  static poolsForPair(params: { chain: Chain; tokenIn: string; tokenOut: string }): string {
    const { chain, tokenIn, tokenOut } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const addressIn = CacheKeyBuilder.addressForGraphQLCacheKey(chain, tokenIn)
    const addressOut = CacheKeyBuilder.addressForGraphQLCacheKey(chain, tokenOut)
    return `poolsForPair:${normalizedChain}:${addressIn}:${addressOut}`
  }

  /**
   * 生成 V3 Pools For Pair 缓存键（CacheLayer.LAYER2）
   * 格式: v3PoolsForPair:chain:token0:token1
   */
  static v3PoolsForPair(params: {
    chain: Chain
    token0?: string
    token1?: string
    tokenIn?: string
    tokenOut?: string
  }): string {
    const { chain, token0, token1, tokenIn, tokenOut } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const t0 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token0 || tokenIn)
    const t1 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token1 || tokenOut)
    const chainId = getChainId(chain)
    const [t0Sorted, t1Sorted] = AddressValidator.tokenSortsBefore(chainId, t0, chainId, t1)
      ? [t0, t1]
      : [t1, t0]
    return `v3PoolsForPair:${normalizedChain}:${t0Sorted}:${t1Sorted}`
  }

  /**
   * 生成 V2 Pairs For Pair 缓存键（CacheLayer.LAYER2）
   * 格式: v2PairsForPair:chain:token0:token1
   */
  static v2PairsForPair(params: {
    chain: Chain
    token0?: string
    token1?: string
    tokenIn?: string
    tokenOut?: string
  }): string {
    const { chain, token0, token1, tokenIn, tokenOut } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const t0 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token0 || tokenIn)
    const t1 = CacheKeyBuilder.addressForGraphQLCacheKey(chain, token1 || tokenOut)
    const chainId = getChainId(chain)
    const [t0Sorted, t1Sorted] = AddressValidator.tokenSortsBefore(chainId, t0, chainId, t1)
      ? [t0, t1]
      : [t1, t0]
    return `v2PairsForPair:${normalizedChain}:${t0Sorted}:${t1Sorted}`
  }

  /**
   * 生成 Is V3 Subgraph Stale 缓存键（CacheLayer.LAYER2）
   * Schema: isV3SubgraphStale(chain: Chain!): Boolean
   * 参数类型：QueryIsV3SubgraphStaleArgs（与 graphql.queries、schema.ts 一致）
   * 格式: isV3SubgraphStale:CHAIN
   */
  static isV3SubgraphStale(params: QueryIsV3SubgraphStaleArgs): string {
    const { chain } = params
    if (!chain) {
      throw new Error(
        'CacheKeyBuilder.isV3SubgraphStale: chain is required (Schema: chain: Chain!)',
      )
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `isV3SubgraphStale:${normalizedChain}`
  }

  /**
   * 生成 Portfolios 缓存键（CacheLayer.LAYER2）
   * 格式: portfolios:ownerAddresses:addr1,addr2:chains:chain1,chain2:lookupTokens:token1,token2:fungibleIds:id1,id2:valueModifiers:mod1,mod2
   *
   * 优化：过滤掉 valueModifiers 中的空数组和默认值，减少缓存键长度
   */
  static portfolios(params: QueryPortfoliosArgs): string {
    const { ownerAddresses, chains, lookupTokens, fungibleIds, valueModifiers } = params
    const sortedAddresses = [...ownerAddresses].sort().join(',')
    const sortedChains = chains ? [...chains].sort().join(',') : ''
    const parts = [
      `portfolios:ownerAddresses:${sortedAddresses}${
        sortedChains ? `:chains:${sortedChains}` : ''
      }`,
    ]
    if (lookupTokens && lookupTokens.length > 0) {
      const tokensStr = lookupTokens
        .map((t) => `${t.chain}:${t.address || ''}`)
        .sort()
        .join(',')
      parts.push(`lookupTokens:${tokensStr}`)
    }
    if (fungibleIds && fungibleIds.length > 0) {
      parts.push(`fungibleIds:${[...fungibleIds].sort().join(',')}`)
    }
    if (valueModifiers && valueModifiers.length > 0) {
      // 过滤掉空数组和默认值，只保留有意义的字段
      const filteredModifiers = valueModifiers
        .map((modifier: any) => {
          const filtered: any = {}

          // 始终包含 ownerAddress（必需字段）
          if (modifier.ownerAddress) {
            filtered.ownerAddress = modifier.ownerAddress
          }

          // 只包含非空数组
          if (
            modifier.tokenIncludeOverrides &&
            Array.isArray(modifier.tokenIncludeOverrides) &&
            modifier.tokenIncludeOverrides.length > 0
          ) {
            filtered.tokenIncludeOverrides = modifier.tokenIncludeOverrides
          }
          if (
            modifier.tokenExcludeOverrides &&
            Array.isArray(modifier.tokenExcludeOverrides) &&
            modifier.tokenExcludeOverrides.length > 0
          ) {
            filtered.tokenExcludeOverrides = modifier.tokenExcludeOverrides
          }

          // 只包含非默认值的布尔值
          if (
            modifier.includeSmallBalances !== undefined &&
            modifier.includeSmallBalances !== true
          ) {
            filtered.includeSmallBalances = modifier.includeSmallBalances
          }
          if (modifier.includeSpamTokens !== undefined && modifier.includeSpamTokens !== true) {
            filtered.includeSpamTokens = modifier.includeSpamTokens
          }

          // 只包含有意义的限制值
          if (modifier.tokenBalancesLimit !== undefined && modifier.tokenBalancesLimit !== null) {
            filtered.tokenBalancesLimit = modifier.tokenBalancesLimit
          }

          return filtered
        })
        .filter((modifier: any) => {
          // 过滤掉只有 ownerAddress 的 modifier（没有其他有意义的值）
          return Object.keys(modifier).length > 1 || modifier.ownerAddress
        })

      if (filteredModifiers.length > 0) {
        // 使用稳定的 JSON 序列化（排序键以确保一致性）
        const serialized = JSON.stringify(
          filteredModifiers,
          Object.keys(filteredModifiers[0] || {}).sort(),
        )
        parts.push(`valueModifiers:${serialized.slice(0, 200)}`) // 增加到 200 字符以容纳更多信息
      }
    }
    return parts.join(':')
  }

  /**
   * 生成 Portfolio.assetActivities 缓存键（与 schema Portfolio 类型一致）
   * Schema: Portfolio { assetActivities(page, pageSize, includeOffChain, ...): [AssetActivity] }
   * 参数与 graphql.queries PortfolioAssetActivitiesArgs 一致，需带 portfolioId（Portfolio.id）
   */
  static portfolioAssetActivities(
    params: { portfolioId: string } & PortfolioAssetActivitiesArgs,
  ): string {
    const { portfolioId, ...args } = params
    const normalizedId = (portfolioId || '').trim().toLowerCase()
    return CacheKeyBuilder.generic('portfolioAssetActivities', {
      portfolioId: normalizedId,
      ...args,
    })
  }

  /**
   * 生成 Portfolio.tokensTotalDenominatedValueChange 缓存键（与 schema Portfolio 类型一致）
   * Schema: Portfolio { tokensTotalDenominatedValueChange(duration: HistoryDuration): AmountChange }
   * 参数与 graphql.queries PortfolioTokensTotalDenominatedValueChangeArgs 一致，需带 portfolioId
   */
  static portfolioTokensTotalDenominatedValueChange(
    params: { portfolioId: string } & PortfolioTokensTotalDenominatedValueChangeArgs,
  ): string {
    const { portfolioId, duration } = params
    const normalizedId = (portfolioId || '').trim().toLowerCase()
    const durationStr = duration !== undefined && duration !== null ? String(duration) : 'default'
    return `portfolioTokensTotalDenominatedValueChange:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 Convert 缓存键（CacheLayer.LAYER2）
   *
   * 数据来源：fromAmount、toCurrency 来自「操作参数 args」（QueryConvertArgs），
   * 即 convert(fromAmount: ..., toCurrency: ...) 的入参，而非父对象字段。
   *
   * Schema: convert(fromAmount: CurrencyAmountInput!, toCurrency: Currency!): Amount
   * CurrencyAmountInput: { currency: Currency!, value: Float!, chain: Chain, address: String }
   *
   * 缓存键完整覆盖上述定义：fromAmount.currency、fromAmount.value、fromAmount.chain?、fromAmount.address?、toCurrency。
   * 格式: convert:from:${currency}:value:${value}:to:${toCurrency}[ :chain:${chain}[ :address:${address}]]
   * 仅 chain 时只带 chain；有 address 时才带 address，不输出空的 ":address:"
   *
   * 规范化规则：
   * - currency / toCurrency：转大写（ETH/Eth/eth → ETH），与 schema 枚举一致
   * - value：数字则 toFixed(18) 后去掉尾随零，保证 1 / 1.0 同键
   * - chain：键中 `chain:<segment>` 的 segment 为 GraphQL Chain 枚举值经 normalizeChain 后再 toLowerCase（与前端/合约路径一致）；`addressForGraphQLCacheKey` 使用 normalizeChain 后的 Chain，禁止把小写串误传给 getChainId
   * - address：与 tokenProject/token 一致，遵循 GraphQL 约定；原生代币（null/空/DEFAULT_NATIVE_ADDRESS/NATIVE）→ ''，非原生仅做大小写规范化
   *
   * @param params - QueryConvertArgs，与 resolver / resolveFieldCache 传入的
   *                 CacheKeys.query({ field: 'convert', fromAmount, toCurrency }) 一致
   * @returns 缓存键字符串
   */
  /** 规范化 Currency 为参与缓存键的字符串（与 schema / 实际查询 convert(toCurrency)、market(currency)、markets(currencies) 一致） */
  private static normalizeCurrencyForKey(currency: unknown): string {
    if (currency == null) {
      return 'USD'
    }
    if (typeof currency === 'string') {
      return currency.toUpperCase()
    }
    if (typeof currency === 'object' && currency !== null && 'value' in currency) {
      const v = (currency as { value: string }).value
      return typeof v === 'string' ? v.toUpperCase() : String(v).toUpperCase()
    }
    return String(currency).toUpperCase()
  }

  static convert(params: QueryConvertArgs): string {
    // 从操作参数 args 解构（与 schema convert(fromAmount, toCurrency) 一一对应；与实际查询 convert(fromAmount, toCurrency) 一致）
    const { fromAmount, toCurrency } = params
    if (!fromAmount) {
      return 'convert:invalid:no-fromAmount'
    }

    // CurrencyAmountInput.currency (required) — 与 token.graphql / landing.graphql 查询货币一致
    const from = CacheKeyBuilder.normalizeCurrencyForKey(fromAmount.currency)
    // CurrencyAmountInput.value (required)
    const fromValue = fromAmount.value
    const valueStr =
      typeof fromValue === 'number'
        ? Number.isInteger(fromValue)
          ? fromValue.toString()
          : fromValue.toFixed(18).replace(/\.?0+$/, '')
        : String(fromValue)
    // convert 第二个参数 toCurrency (required) — 与 schema convert(fromAmount, toCurrency: Currency!) 一致
    const to = CacheKeyBuilder.normalizeCurrencyForKey(toCurrency)

    const base = `convert:from:${from}:value:${valueStr}:to:${to}`

    // CurrencyAmountInput.chain / address（schema 可选）：仅参与键当存在或可推断默认链时
    const inputChain = fromAmount.chain
    const inputAddress = fromAmount.address
    let effectiveChain: Chain | Maybe<string> = inputChain
    let effectiveAddress: Maybe<string> = inputAddress
    if (effectiveChain == null) {
      const defaultChain = CURRENCY_SYMBOL_TO_DEFAULT_CHAIN[from]
      if (defaultChain != null) {
        effectiveChain = defaultChain
        // 显式把 null/undefined/空串 视为 native，与 convertDataApiService.isEmptyAddress 语义一致
        const hasValidAddress = effectiveAddress != null && String(effectiveAddress).trim() !== ''
        effectiveAddress = hasValidAddress ? effectiveAddress : null
      }
    }
    if (effectiveChain != null) {
      const chainRaw = typeof effectiveChain === 'string' ? effectiveChain : String(effectiveChain)
      const chainForAddress = CacheKeyBuilder.normalizeChain(chainRaw as Chain) as Chain
      const chainStr = chainForAddress.toLowerCase()
      const addrStr = CacheKeyBuilder.addressForGraphQLCacheKey(chainForAddress, effectiveAddress)
      // 只有 chain 时只带 chain；有 address 时才带 address，避免键尾出现空的 ":address:"
      if (addrStr !== '') {
        return `${base}:chain:${chainStr}:address:${addrStr}`
      }
      return `${base}:chain:${chainStr}`
    }
    return base
  }

  /**
   * 生成 Mutation 缓存键（完全使用 graphql.queries 的 Mutation 类型）
   * 参数类型：MutationCacheKeyParamsUnion（Mutation 各字段的 MutationCacheKeyParams 联合），无别名
   * Schema: type Mutation { assetActivity: AssetActivity; heartbeat: Status; unsubscribe: Status }
   */
  static mutation(params: MutationCacheKeyParamsUnion): string {
    switch (params.field) {
      case 'assetActivity':
        return CacheKeyBuilder.mutationAssetActivity(params)
      case 'heartbeat':
        return CacheKeyBuilder.mutationHeartbeat(params)
      case 'unsubscribe':
        return CacheKeyBuilder.mutationUnsubscribe(params)
      default: {
        const _: never = params
        return ''
      }
    }
  }

  /**
   * 生成 Mutation.assetActivity 缓存键
   * 类型与名称仅使用 graphql.queries：Mutation，MutationAssetActivityArgs（无别名）
   * Schema: type Mutation { assetActivity(input: AssetActivityInput!): AssetActivity! }
   * 参数类型：MutationAssetActivityArgs；key 前缀与 graphql.queries 类型名一致：MutationAssetActivity
   */
  static mutationAssetActivity(params: MutationAssetActivityArgs): string {
    const { input } = params
    if (!input) {
      throw new Error(
        'CacheKeyBuilder.mutationAssetActivity: input is required (Schema: input: AssetActivityInput!)',
      )
    }
    const timestamp =
      input.timestamp !== undefined && input.timestamp !== null ? String(input.timestamp) : ''
    const chainStr = input.chain ? CacheKeyBuilder.normalizeChain(input.chain) : ''
    const detailsStr =
      input.details != null
        ? JSON.stringify(input.details, Object.keys(input.details as object).sort())
        : ''
    return `MutationAssetActivity:timestamp:${timestamp}:chain:${chainStr}:details:${CacheKeyBuilder.simpleHash(
      detailsStr,
    )}`
  }

  /**
   * 生成 Mutation.heartbeat 缓存键
   * 类型与名称仅使用 graphql.queries：Mutation，MutationHeartbeatArgs（无别名）
   * Schema: type Mutation { heartbeat(subscriptionId: ID!, type: SubscriptionType!): Status! }
   * 参数类型：MutationHeartbeatArgs；key 前缀与 graphql.queries 类型名一致：MutationHeartbeat
   */
  static mutationHeartbeat(params: MutationHeartbeatArgs): string {
    const { subscriptionId, type } = params
    if (subscriptionId == null || subscriptionId === '') {
      throw new Error(
        'CacheKeyBuilder.mutationHeartbeat: subscriptionId is required (Schema: subscriptionId: ID!)',
      )
    }
    const typeStr = (typeof type === 'string' ? type : String(type)).toUpperCase()
    return `MutationHeartbeat:${subscriptionId}:${typeStr}`
  }

  /**
   * 生成 Mutation.unsubscribe 缓存键
   * 类型与名称仅使用 graphql.queries：Mutation，MutationUnsubscribeArgs（无别名）
   * Schema: type Mutation { unsubscribe(subscriptionId: ID!, type: SubscriptionType!): Status! }
   * 参数类型：MutationUnsubscribeArgs；key 前缀与 graphql.queries 类型名一致：MutationUnsubscribe
   */
  static mutationUnsubscribe(params: MutationUnsubscribeArgs): string {
    const { subscriptionId, type } = params
    if (subscriptionId == null || subscriptionId === '') {
      throw new Error(
        'CacheKeyBuilder.mutationUnsubscribe: subscriptionId is required (Schema: subscriptionId: ID!)',
      )
    }
    const typeStr = (typeof type === 'string' ? type : String(type)).toUpperCase()
    return `MutationUnsubscribe:${subscriptionId}:${typeStr}`
  }

  /**
   * 生成 Subscription.onAssetActivity 缓存键
   * 类型与名称仅使用 graphql.queries：Subscription，SubscriptionOnAssetActivityArgs（无别名）
   * Schema: type Subscription { onAssetActivity(subscriptionId: ID!, addresses: [String!]!): AssetActivity }
   * 参数类型：SubscriptionOnAssetActivityArgs；key 前缀与 graphql.queries 类型名一致：SubscriptionOnAssetActivity
   */
  static subscriptionOnAssetActivity(params: SubscriptionOnAssetActivityArgs): string {
    const { subscriptionId, addresses } = params
    if (subscriptionId == null || subscriptionId === '') {
      throw new Error(
        'CacheKeyBuilder.subscriptionOnAssetActivity: subscriptionId is required (Schema: subscriptionId: ID!)',
      )
    }
    if (!addresses || addresses.length === 0) {
      throw new Error(
        'CacheKeyBuilder.subscriptionOnAssetActivity: addresses is required (Schema: addresses: [String!]!)',
      )
    }
    const addressesStr = [...addresses]
      .map((a) => (a || '').trim().toLowerCase())
      .sort()
      .join(',')
    return `SubscriptionOnAssetActivity:${subscriptionId}:addresses:${CacheKeyBuilder.simpleHash(
      addressesStr,
    )}`
  }

  /**
   * 生成 Subscription 缓存键（完全使用 graphql.queries 的 Subscription 类型）
   * 参数类型：SubscriptionCacheKeyParamsUnion（Subscription 各字段的 SubscriptionCacheKeyParams 联合），无别名
   * Schema: type Subscription { onAssetActivity(subscriptionId: ID!, addresses: [String!]!): AssetActivity }
   */
  static subscription(params: SubscriptionCacheKeyParamsUnion): string {
    switch (params.field) {
      case 'onAssetActivity':
        return CacheKeyBuilder.subscriptionOnAssetActivity(params)
      default:
        throw new Error(
          `Unsupported subscription field: ${String(
            (params as SubscriptionCacheKeyParamsUnion & { field?: string }).field,
          )}`,
        )
    }
  }

  /**
   * 生成 Token Projects 缓存键（CacheLayer.LAYER2）
   *
   * 对应 GraphQL schema: tokenProjects(contracts: [ContractInput!]!): [TokenProject]
   *
   * 格式: tokenProjects:contracts:chain1:addr1|chain2:addr2|chain3:addr3
   *
   * ⚠️ IMPORTANT: 完全匹配 ContractInput 类型定义
   * - chain: Chain! (必需)
   * - address: String (可选，原生代币可能为 null/undefined)
   *
   * ✅ 处理逻辑：
   * - 对 contracts 进行排序（先按 chain，再按 address）
   * - 镜像请求参数：null/undefined/'' 保持空，仅做大小写规范化
   *
   * @param params - TokenProjects 缓存键参数
   * @param params.contracts - 合约列表（ContractInput[]，完全匹配 schema 定义）
   * @returns 缓存键字符串
   */
  static tokenProjects(params: QueryTokenProjectsArgs): string {
    const { contracts } = params

    // ✅ 对 contracts 进行排序，确保缓存键一致性
    // 先按 chain 排序，再按 address 排序（null/undefined 排在前面）
    const sortedContracts = [...contracts]
      .sort((a, b) => {
        if (a.chain !== b.chain) {
          return a.chain.toString().localeCompare(b.chain.toString())
        }
        const addrA = a.address || ''
        const addrB = b.address || ''
        return addrA.localeCompare(addrB)
      })
      .map((c) => {
        // ✅ 镜像请求参数：null/undefined/'' 保持空，仅做大小写规范化
        const addressForKey =
          c.address == null || (typeof c.address === 'string' && c.address.trim() === '')
            ? ''
            : c.chain === Chain.Solana
            ? c.address.trim()
            : c.address.trim().toLowerCase()
        return `${c.chain}:${addressForKey}`
      })
      .join('|')

    return `tokenProjects:contracts:${sortedContracts}`
  }

  /**
   * 生成 Tokens 缓存键（CacheLayer.LAYER2）
   *
   * 对应 GraphQL schema: tokens(contracts: [ContractInput!]!): [Token]
   *
   * 格式: tokens:contracts:chain1:addr1|chain2:addr2|chain3:addr3
   *
   * ⚠️ IMPORTANT: 完全匹配 ContractInput 类型定义
   * - chain: Chain! (必需)
   * - address: String (可选，原生代币可能为 null/undefined)
   *
   * ✅ 处理逻辑：
   * - 对 contracts 进行排序（先按 chain，再按 address）
   * - 镜像请求参数：null/undefined/'' 保持空，仅做大小写规范化
   *
   * @param params - Tokens 缓存键参数
   * @param params.contracts - 合约列表（ContractInput[]，完全匹配 schema 定义）
   * @returns 缓存键字符串
   */
  static tokens(params: QueryTokensArgs): string {
    const { contracts } = params

    // ✅ 对 contracts 进行排序，确保缓存键一致性
    // 先按 chain 排序，再按 address 排序（null/undefined 排在前面）
    const sortedContracts = [...contracts]
      .sort((a, b) => {
        // 先按 chain 排序
        if (a.chain !== b.chain) {
          return a.chain.toString().localeCompare(b.chain.toString())
        }
        // 再按 address 排序（null/undefined 排在前面）
        const addrA = a.address || ''
        const addrB = b.address || ''
        return addrA.localeCompare(addrB)
      })
      .map((c) => {
        // ✅ 镜像请求参数：null/undefined/'' 保持空，仅做大小写规范化
        const addressForKey =
          c.address == null || (typeof c.address === 'string' && c.address.trim() === '')
            ? ''
            : c.chain === Chain.Solana
            ? c.address.trim()
            : c.address.trim().toLowerCase()
        return `${c.chain}:${addressForKey}`
      })
      .join('|')

    return `tokens:contracts:${sortedContracts}`
  }

  /**
   * 生成 Historical Protocol Volume 缓存键（CacheLayer.LAYER2）
   * 格式: historicalProtocolVolume:chain:version:duration:currency
   */
  static historicalProtocolVolume(params: QueryHistoricalProtocolVolumeArgs): string {
    const { chain, version, duration } = params
    // ✅ 确保 enum 值转换为字符串（ProtocolVersion 和 HistoryDuration 都是字符串枚举）
    const versionStr = typeof version === 'string' ? version : String(version)
    const durationStr = typeof duration === 'string' ? duration : String(duration)
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `historicalProtocolVolume:${normalizedChain}:${versionStr}:${durationStr}`
  }

  /**
   * 生成 Explore Stats 缓存键（CacheLayer.LAYER2）
   * 格式: exploreStats:chainId:configHash
   * chainId 可以是具体的链 ID（如 "1"）或 "ALL_NETWORKS"
   * configHash 是配置参数的哈希值，用于区分不同的配置组合
   */
  static exploreStats(params: ExploreStatsCacheKeyParams): string {
    const { chainId, ...configParams } = params

    // 如果只有 chainId，保持向后兼容（不包含配置参数）
    const hasConfigParams =
      Object.keys(configParams).length > 0 &&
      Object.values(configParams).some((v) => v !== undefined)

    if (!hasConfigParams) {
      return `exploreStats:${chainId}`
    }

    // 生成配置参数的哈希值
    // 只包含影响结果的参数，按字母顺序排序以确保一致性
    const configParts: string[] = []
    if (configParams.defaultPoolLimit !== undefined) {
      configParts.push(`poolLimit:${configParams.defaultPoolLimit}`)
    }
    if (configParams.defaultTokenLimit !== undefined) {
      configParts.push(`tokenLimit:${configParams.defaultTokenLimit}`)
    }
    if (configParams.sortPoolsByTvl !== undefined) {
      configParts.push(`sortPoolsByTvl:${configParams.sortPoolsByTvl}`)
    }
    if (configParams.sortTokensByVolume !== undefined) {
      configParts.push(`sortTokensByVolume:${configParams.sortTokensByVolume}`)
    }
    if (configParams.includeTokenStats !== undefined) {
      configParts.push(`includeTokenStats:${configParams.includeTokenStats}`)
    }
    if (configParams.includePoolStats !== undefined) {
      configParts.push(`includePoolStats:${configParams.includePoolStats}`)
    }
    if (configParams.filterSpamTokens !== undefined) {
      configParts.push(`filterSpamTokens:${configParams.filterSpamTokens}`)
    }
    if (configParams.includePriceHistory !== undefined) {
      configParts.push(`includePriceHistory:${configParams.includePriceHistory}`)
    }
    if (configParams.includeBoostedApr !== undefined) {
      configParts.push(`includeBoostedApr:${configParams.includeBoostedApr}`)
    }
    if (configParams.exploreStatsDetailLevel !== undefined) {
      configParts.push(`exploreStatsDetailLevel:${configParams.exploreStatsDetailLevel}`)
    }

    // 生成配置哈希（使用简单的字符串哈希）
    const configString = configParts.join('|')
    // 使用简单的哈希函数生成短哈希（8位十六进制）
    const configHash = CacheKeyBuilder.simpleHash(configString).substring(0, 8)

    return `exploreStats:${chainId}:${configHash}`
  }

  /**
   * 判断缓存键是否属于给定链 ID 段（与 `exploreStats` 键格式一致，避免数字前缀误匹配）。
   *
   * - `exploreStats:<chainId>`（无配置哈希的兼容键）
   * - `exploreStats:<chainId>:<configHash>`
   *
   * 例如链 `1` 匹配 `exploreStats:1` / `exploreStats:1:deadbeef`，不匹配 `exploreStats:12:…`。
   */
  static cacheKeyMatchesExploreStatsChainId(key: string, chainSegment: string): boolean {
    const prefix = 'exploreStats:'
    if (!key.startsWith(prefix)) {
      return false
    }
    const rest = key.slice(prefix.length)
    if (rest === chainSegment) {
      return true
    }
    return rest.startsWith(`${chainSegment}:`)
  }

  /**
   * 简单的字符串哈希函数（用于生成配置哈希）
   * 返回十六进制字符串
   */
  private static simpleHash(str: string): string {
    let hash = 0
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i)
      hash = (hash << 5) - hash + char
      hash = hash & hash // Convert to 32bit integer
    }
    return Math.abs(hash).toString(16)
  }

  /**
   * 生成 Protocol Stats 缓存键（CacheLayer.LAYER2）
   * 格式: protocolStats:chainId（chainId 为数字链 ID 或 ALL_NETWORKS）
   */
  static protocolStats(params: { chainId: string }): string {
    return `protocolStats:${params.chainId}`
  }

  /**
   * 生成 List Positions 缓存键（CacheLayer.LAYER2）
   * 格式: listPositions:owner:chainIds:protocolVersions:positionStatuses:pageSize:pageToken:includeHidden
   */
  /**
   * 生成 Token Rankings 缓存键（CacheLayer.LAYER2）
   * 格式: tokenRankings:chainId:limit（与 CacheTTL.getTTLByKeySync 的 tokenRankings:/tokenRankings:ALL_NETWORKS: 匹配）
   */
  static tokenRankings(params: { chainId: string; limit?: number }): string {
    const { chainId, limit } = params
    return `tokenRankings:${chainId}:${limit || 100}`
  }

  /**
   * 生成 Search Tokens 缓存键（CacheLayer.LAYER2）
   * 格式: searchTokens:searchQuery:chainIds:page:size
   */
  static searchTokens(
    params: QuerySearchTokensArgs & { chainIds?: number[]; page?: number; size?: number },
  ): string {
    const { searchQuery, chains, tokenSearchV2Enabled, chainIds, page = 1, size = 50 } = params
    // 使用 chainIds 如果提供，否则从 chains 转换
    const finalChainIds =
      chainIds ||
      (chains && chains.length > 0
        ? chains.map((c) => {
            // 这里需要将 Chain 转换为 chainId，但为了缓存键，我们使用 chains
            return c
          })
        : [])
    const sortedChainIds =
      finalChainIds && finalChainIds.length > 0 ? [...finalChainIds].sort().join(',') : 'all'
    const normalizedQuery = searchQuery.toLowerCase().trim()
    const v2Enabled = tokenSearchV2Enabled !== undefined ? tokenSearchV2Enabled : false
    return `${CacheKeyTypeEnum.SEARCH_TOKENS}:${normalizedQuery}:${sortedChainIds}:${page}:${size}:v2:${v2Enabled}:${GRAPHQL_NATIVE_DISPLAY_CACHE_VERSION}`
  }

  /**
   * 生成 Get Pair 缓存键（CacheLayer.LAYER2）
   * 格式: getPair:chainId:pairAddress 或 getPair:chainId:token0Address:token1Address
   */
  static getPair(params: {
    chainId: number
    pairAddress?: string
    token0Address?: string
    token1Address?: string
  }): string {
    const { chainId, pairAddress, token0Address, token1Address } = params
    if (pairAddress) {
      return `${CacheKeyTypeEnum.GET_PAIR}:${chainId}:${pairAddress.toLowerCase()}`
    }
    if (token0Address && token1Address) {
      const [t0, t1] = AddressValidator.tokenSortsBefore(
        chainId,
        token0Address,
        chainId,
        token1Address,
      )
        ? [token0Address.toLowerCase(), token1Address.toLowerCase()]
        : [token1Address.toLowerCase(), token0Address.toLowerCase()]
      return `${CacheKeyTypeEnum.GET_PAIR}:${chainId}:${t0}:${t1}`
    }
    throw new Error(
      'GetPairCacheKeyParams: Either pairAddress or both token0Address and token1Address must be provided.',
    )
  }

  /**
   * 生成 Get Pool 缓存键（CacheLayer.LAYER2）
   * 格式: getPool:chainId:poolId:protocolVersion（protocolVersion 为 proto 枚举数值，UNSPECIFIED=0）
   */
  static getPool(params: { chainId: number; poolId: string; protocolVersion: number }): string {
    const { chainId, poolId, protocolVersion } = params
    const normalized = poolId.toLowerCase().trim()
    return `getPool:${chainId}:${normalized}:${protocolVersion}`
  }

  /**
   * 生成 Get Rewards 缓存键（CacheLayer.LAYER2）
   * 与 proto GetRewardsRequest 一致：walletAddress, chainIds, reload
   * 格式: getRewards:walletAddress:sortedChainIds:reload
   */
  static getRewards(params: {
    walletAddress: string
    chainIds: number[]
    reload?: boolean
  }): string {
    const { walletAddress, chainIds, reload } = params
    const sorted = [...(chainIds ?? [])].sort((a, b) => a - b).join(',')
    return `${CacheKeyTypeEnum.GET_REWARDS}:${walletAddress.toLowerCase()}:${sorted}:${
      reload === true ? '1' : '0'
    }`
  }

  /**
   * 生成 Get Position 缓存键
   * 格式: getPosition:owner:chainId:protocolVersion:tokenId 或 getPosition:owner:chainId:protocolVersion:pairAddress
   */
  static getPosition(params: {
    owner: string
    chainId: number
    protocolVersion?: number | string
    tokenId?: string
    pairAddress?: string
  }): string {
    const { owner, chainId, protocolVersion, tokenId, pairAddress } = params
    const parts = ['position', owner.toLowerCase(), chainId.toString()]
    if (protocolVersion !== undefined) {
      parts.push(typeof protocolVersion === 'string' ? protocolVersion : protocolVersion.toString())
    }
    if (tokenId) {
      parts.push(`tokenId:${tokenId}`)
    } else if (pairAddress) {
      parts.push(`pairAddress:${pairAddress.toLowerCase()}`)
    }
    return parts.join(':')
  }

  static listPositions(params: {
    owner: string
    chainIds?: number[]
    protocolVersions?: Array<number | string>
    positionStatuses?: Array<number | string>
    pageSize?: number
    pageToken?: string
    includeHidden?: boolean
  }): string {
    const {
      owner,
      chainIds,
      protocolVersions,
      positionStatuses,
      pageSize,
      pageToken,
      includeHidden,
    } = params

    const normalizedOwner = owner.toLowerCase()
    const chainIdsStr = chainIds && chainIds.length > 0 ? chainIds.sort().join(',') : 'all'
    const protocolVersionsStr =
      protocolVersions && protocolVersions.length > 0
        ? protocolVersions.map(String).sort().join(',')
        : 'all'
    const positionStatusesStr =
      positionStatuses && positionStatuses.length > 0
        ? positionStatuses.map(String).sort().join(',')
        : 'all'
    const pageSizeStr = pageSize ? String(pageSize) : 'default'
    const pageTokenStr = pageToken || 'first'
    const includeHiddenStr = includeHidden ? 'true' : 'false'

    return `position:${normalizedOwner}:${chainIdsStr}:${protocolVersionsStr}:${positionStatusesStr}:${pageSizeStr}:${pageTokenStr}:${includeHiddenStr}`
  }

  /**
   * 生成 List Pools 缓存键（CacheLayer.LAYER2）
   * 格式: listPools:token0:token1:chainIds:protocolVersions:pageSize:pageToken
   * token0/token1 规范顺序：与 getPair/v3PoolsForTokenPair 一致，用 tokenSortsBefore 保证 token0 < token1，避免 (A,B) 与 (B,A) 分键
   */
  static listPools(params: {
    token0?: string
    token1?: string
    chainIds?: number[]
    protocolVersions?: number[]
    pageSize?: number
    pageToken?: string
    fee?: number
    hooks?: string
    tickSpacing?: number
  }): string {
    const {
      token0,
      token1,
      chainIds,
      protocolVersions,
      pageSize,
      pageToken,
      fee,
      hooks,
      tickSpacing,
    } = params

    let token0Str = token0 ? token0.toLowerCase() : 'all'
    let token1Str = token1 ? token1.toLowerCase() : 'all'
    if (token0Str !== 'all' && token1Str !== 'all') {
      const chainId = chainIds && chainIds.length > 0 ? chainIds[0]! : 1
      if (!AddressValidator.tokenSortsBefore(chainId, token0Str, chainId, token1Str)) {
        ;[token0Str, token1Str] = [token1Str, token0Str]
      }
    }
    const chainIdsStr = chainIds && chainIds.length > 0 ? chainIds.sort().join(',') : 'all'
    const protocolVersionsStr =
      protocolVersions && protocolVersions.length > 0
        ? protocolVersions.map(String).sort().join(',')
        : 'all'
    const pageSizeStr = pageSize ? String(pageSize) : 'default'
    const pageTokenStr = pageToken || 'first'
    const feeStr = fee !== undefined && Number.isFinite(fee) ? String(fee) : 'any'
    const hooksStr = hooks && hooks.trim() !== '' ? hooks.trim().toLowerCase() : 'any'
    const tickSpacingStr =
      tickSpacing !== undefined && Number.isFinite(tickSpacing) ? String(tickSpacing) : 'any'

    return `${CacheKeyTypeEnum.LIST_POOLS}:${token0Str}:${token1Str}:${chainIdsStr}:${protocolVersionsStr}:${pageSizeStr}:${pageTokenStr}:fee:${feeStr}:hooks:${hooksStr}:ts:${tickSpacingStr}`
  }

  /**
   * 生成 Logo URI 缓存键（CacheLayer.LAYER2）
   * 格式: logoURI:url:<encoded-url>
   * 用于图片代理服务的缓存键，与数据源中的 logoURI 字段保持一致
   */
  static logoUri(params: { url: string }): string {
    const { url } = params
    // URL 需要编码以确保缓存键的一致性
    // 使用 encodeURIComponent 来编码 URL，但保持格式简洁
    const encodedUrl = encodeURIComponent(url)
    return `${CacheKeyTypeEnum.LOGO_URI}:url:${encodedUrl}`
  }

  /**
   * 生成 Image 对象缓存键（CacheLayer.LAYER2）
   * 格式: image:url:<encoded-url> 或 image:id:<id>
   * 用于缓存完整的 Image 对象（包含 id, url, dimensions），避免重复计算
   *
   * @param params - Image 缓存键参数
   * @returns 缓存键字符串
   */
  static image(params: { originalUrl: string; id?: string }): string {
    const { originalUrl, id } = params
    // 优先使用 originalUrl（更稳定），如果没有则使用 id
    if (originalUrl) {
      const encodedUrl = encodeURIComponent(originalUrl)
      return `${CacheKeyTypeEnum.IMAGE}:url:${encodedUrl}`
    }
    if (id) {
      return `${CacheKeyTypeEnum.IMAGE}:id:${id}`
    }
    // Fallback: 使用 originalUrl 的 hash（如果存在）
    throw new Error('Image cache key requires either originalUrl or id')
  }

  /**
   * 生成图片二进制内容缓存键（CacheLayer.LAYER2）
   * 格式: ImageContent:url:<encoded-url>
   * 用于 imageProxy 缓存图片 Buffer，与 CacheKeys.image() 存 Image 对象分离，保证类型一致
   */
  static imageContent(params: { originalUrl: string }): string {
    const encodedUrl = encodeURIComponent(params.originalUrl)
    return `${CacheKeyTypeEnum.IMAGE_CONTENT}:url:${encodedUrl}`
  }

  /**
   * 生成通用缓存键（向后兼容 generateCacheKey）
   * 格式: queryName:key1:value1|key2:value2
   */
  static generic(queryName: string, variables: Record<string, any> = {}): string {
    // Sort variables to ensure consistent key generation
    const sortedVars = Object.keys(variables)
      .sort()
      .map((key) => `${key}:${JSON.stringify(variables[key])}`)
      .join('|')
    return `${queryName}:${sortedVars}`
  }

  /**
   * 解析缓存键，提取信息
   */
  static parse(key: string): {
    type: CacheKeyTypeEnum | string
    layer: CacheLayer
    parts: string[]
    params?: Record<string, any>
  } {
    const parts = key.split(':')
    const layer = getCacheLayerFromKey(key)

    // 尝试识别缓存键类型
    let type: CacheKeyTypeEnum | string = parts[0]
    if (Object.values(CacheKeyTypeEnum).includes(parts[0] as CacheKeyTypeEnum)) {
      type = parts[0] as CacheKeyTypeEnum
    }

    // 尝试解析参数
    const params: Record<string, any> = {}
    if (type === CacheKeyTypeEnum.TOKEN && parts.length >= 3) {
      params.chain = parts[1]
      params.address = parts[2]
    } else if (type === CacheKeyTypeEnum.TOP_V3_POOLS && parts.length >= 3) {
      params.chain = parts[1]
      for (let i = 2; i < parts.length; i++) {
        const [key, value] = parts[i].split(':')
        if (key && value) {
          params[key] = isNaN(Number(value)) ? value : Number(value)
        }
      }
    } else if (type === CacheKeyTypeEnum.TOKEN_MARKET && parts.length >= 5) {
      params.chain = parts[2]
      params.address = parts[3]
      params.currency = parts[4]
    } else if (type === 'trmScreen' && parts.length === 2) {
      params.address = parts[1].toLowerCase()
    }

    return {
      type,
      layer,
      parts,
      params: Object.keys(params).length > 0 ? params : undefined,
    }
  }

  /**
   * 验证缓存键格式是否正确
   */
  static validate(key: string): { valid: boolean; error?: string } {
    if (!key || typeof key !== 'string') {
      return { valid: false, error: 'Cache key must be a non-empty string' }
    }

    if (key.length > 500) {
      return { valid: false, error: 'Cache key is too long (max 500 characters)' }
    }

    // 检查是否包含非法字符
    if (!/^[a-zA-Z0-9:_|.-]+$/.test(key)) {
      return { valid: false, error: 'Cache key contains invalid characters' }
    }

    return { valid: true }
  }

  /**
   * 获取缓存键的层级信息
   */
  static getLayer(key: string): CacheLayer {
    return getCacheLayerFromKey(key)
  }

  /**
   * 检查缓存键是否属于指定类型
   */
  static isType(key: string, type: CacheKeyTypeEnum): boolean {
    return key.startsWith(`${type}:`)
  }

  /**
   * 检查缓存键是否属于指定层级
   */
  static isLayer(key: string, layer: CacheLayer): boolean {
    return getCacheLayerFromKey(key) === layer
  }

  /**
   * 生成 TRM Screen 缓存键（CacheLayer.LAYER2）
   * 格式: trmScreen:address
   */
  static trmScreen(params: { address: string }): string {
    const { address } = params
    return `trmScreen:${address.toLowerCase()}`
  }

  /**
   * 生成 Block Info 缓存键（CacheLayer.LAYER2）
   * 格式: blockInfo:chainId
   * ✅ 区块号缓存只通过本键构建与识别：全项目统一使用 CacheKeys.blockInfo(chainId)，勿使用 blockNumber 等其它键。
   */
  static blockInfo(chainId: number): string {
    return `blockInfo:${chainId}`
  }

  /**
   * 生成 Gas Price 缓存键（CacheLayer.LAYER2）
   * 格式: gasPrice:chainId
   */
  static gasPrice(chainId: number): string {
    return `gasPrice:${chainId}`
  }

  /**
   * 生成 DNS 解析结果缓存键（CacheLayer.LAYER2）
   * 格式: DNS:hostname
   *
   * 用于缓存域名到 IP 地址的解析结果，避免重复 DNS 查询
   *
   * @param hostname - 要解析的主机名
   * @returns 缓存键字符串
   */
  static dns(hostname: string): string {
    if (!hostname || hostname.trim() === '') {
      throw new Error('CacheKeyBuilder.dns: hostname is required')
    }
    // 规范化主机名：转换为小写，去除前后空格
    const normalizedHostname = hostname.trim().toLowerCase()
    return `${CacheKeyTypeEnum.DNS}:${normalizedHostname}`
  }

  /**
   * 生成 DNS 服务器健康状态缓存键（CacheLayer.LAYER2）
   * 格式: DNS_HEALTH:server
   *
   * 用于缓存 DNS 服务器的健康检查结果，避免频繁检查
   *
   * @param server - DNS 服务器地址（如 '8.8.8.8' 或 'system'）
   * @returns 缓存键字符串
   */
  static dnsHealth(server: string): string {
    if (!server || server.trim() === '') {
      throw new Error('CacheKeyBuilder.dnsHealth: server is required')
    }
    // 规范化服务器地址：转换为小写，去除前后空格
    const normalizedServer = server.trim().toLowerCase()
    return `${CacheKeyTypeEnum.DNS_HEALTH}:${normalizedServer}`
  }

  /**
   * 生成 Daily Protocol TVL 缓存键（CacheLayer.LAYER2）
   * 格式: dailyProtocolTvl:chain:version
   */
  static dailyProtocolTvl(params: QueryDailyProtocolTvlArgs): string {
    const { chain, version } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    return `dailyProtocolTvl:${normalizedChain}:${version}`
  }

  /**
   * 生成 NFT Assets 缓存键（CacheLayer.LAYER2）
   * 格式: nftAssets:chain:address:orderBy:asc:filter:after:first
   */
  static nftAssets(params: QueryNftAssetsArgs): string {
    const { chain, address, orderBy, asc, filter, after, first } = params
    if (!chain) {
      throw new Error('nftAssets: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = ['nftAssets', normalizedChain, address.toLowerCase()]
    if (orderBy) {
      parts.push(`orderBy:${orderBy}`)
    }
    if (asc !== undefined) {
      parts.push(`asc:${asc}`)
    }
    if (filter) {
      parts.push(`filter:${JSON.stringify(filter)}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NFT Balances 缓存键（CacheLayer.LAYER2）
   * 格式: nftBalances:ownerAddress:chains:filter:after:first
   */
  static nftBalances(params: QueryNftBalancesArgs): string {
    const { ownerAddress, chains, filter, after, first } = params
    const parts = ['nftBalances', ownerAddress.toLowerCase()]
    if (chains && chains.length > 0) {
      const sortedChains = [...chains].sort().join(',')
      parts.push(`chains:${sortedChains}`)
    }
    if (filter) {
      parts.push(`filter:${JSON.stringify(filter)}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NFT Route 缓存键（CacheLayer.LAYER2）
   * 格式: nftRoute:chain:senderAddress:nftTrades:tokenTrades
   */
  static nftRoute(params: QueryNftRouteArgs): string {
    const { chain, senderAddress, nftTrades, tokenTrades } = params
    if (!chain) {
      throw new Error('nftRoute: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = ['nftRoute', normalizedChain, senderAddress.toLowerCase()]
    if (nftTrades && nftTrades.length > 0) {
      parts.push(`nftTrades:${nftTrades.length}`)
    }
    if (tokenTrades && tokenTrades.length > 0) {
      parts.push(`tokenTrades:${tokenTrades.length}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NFT Activity 缓存键（CacheLayer.LAYER2）
   * 格式: nftActivity:chain:filter:after:first
   */
  static nftActivity(params: QueryNftActivityArgs): string {
    const { chain, filter, after, first } = params
    if (!chain) {
      throw new Error('nftActivity: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = ['nftActivity', normalizedChain]
    if (filter) {
      parts.push(`filter:${JSON.stringify(filter)}`)
    }
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NFT Collection Balances 缓存键（CacheLayer.LAYER2）
   * 格式: nftCollectionBalances:chain:ownerAddress:after:first
   */
  static nftCollectionBalances(params: QueryNftCollectionBalancesArgs): string {
    const { chain, ownerAddress, after, first } = params
    if (!chain) {
      throw new Error('nftCollectionBalances: chain is required')
    }
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const parts = ['nftCollectionBalances', normalizedChain, ownerAddress.toLowerCase()]
    if (after) {
      parts.push(`after:${after}`)
    }
    if (first !== undefined) {
      parts.push(`first:${first}`)
    }
    return parts.join(':')
  }

  /**
   * 生成 NftAsset.listings 缓存键（与 schema NftAsset 类型一致）
   * Schema: NftAsset { listings(chain, asc, first, last, after, before): NftOrderConnection }
   * 参数与 graphql.queries NftAssetListingsArgs 一致，需带 nftAssetId（NftAsset.id）
   */
  static nftAssetListings(params: { nftAssetId: string } & NftAssetListingsArgs): string {
    const { nftAssetId, ...args } = params
    const normalizedId = (nftAssetId || '').trim().toLowerCase()
    return CacheKeyBuilder.generic('nftAssetListings', { nftAssetId: normalizedId, ...args })
  }

  /**
   * 生成 NftCollection.markets 缓存键（与 schema NftCollection 类型一致）
   * Schema: NftCollection { markets(currencies: [Currency!]!): [NftCollectionMarket!] }
   * 参数与 graphql.queries NftCollectionMarketsArgs 一致，需带 collectionId（NftCollection.id 或 collectionId）
   */
  static nftCollectionMarkets(params: { collectionId: string } & NftCollectionMarketsArgs): string {
    const { collectionId, currencies } = params
    const normalizedId = (collectionId || '').trim().toLowerCase()
    const currenciesStr =
      currencies && currencies.length > 0 ? [...currencies].sort().join(',') : ''
    return `nftCollectionMarkets:${normalizedId}:currencies:${currenciesStr}`
  }

  /**
   * 生成 NftCollectionMarket.floorPricePercentChange 缓存键（与 schema 一致）
   * 参数与 graphql.queries NftCollectionMarketFloorPricePercentChangeArgs 一致，需带 marketId
   */
  static nftCollectionMarketFloorPricePercentChange(
    params: { marketId: string } & NftCollectionMarketFloorPricePercentChangeArgs,
  ): string {
    const { marketId, duration } = params
    const normalizedId = (marketId || '').trim().toLowerCase()
    const durationStr = duration !== undefined && duration !== null ? String(duration) : 'default'
    return `nftCollectionMarketFloorPricePercentChange:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 NftCollectionMarket.marketplaces 缓存键（与 schema 一致）
   * 参数与 graphql.queries NftCollectionMarketMarketplacesArgs 一致，需带 marketId
   */
  static nftCollectionMarketMarketplaces(
    params: { marketId: string } & NftCollectionMarketMarketplacesArgs,
  ): string {
    const { marketId, marketplaces } = params
    const normalizedId = (marketId || '').trim().toLowerCase()
    const marketplacesStr =
      marketplaces && marketplaces.length > 0 ? [...marketplaces].sort().join(',') : 'all'
    return `nftCollectionMarketMarketplaces:${normalizedId}:${marketplacesStr}`
  }

  /**
   * 生成 NftCollectionMarket.sales 缓存键（与 schema 一致）
   * 参数与 graphql.queries NftCollectionMarketSalesArgs 一致，需带 marketId
   */
  static nftCollectionMarketSales(
    params: { marketId: string } & NftCollectionMarketSalesArgs,
  ): string {
    const { marketId, duration } = params
    const normalizedId = (marketId || '').trim().toLowerCase()
    const durationStr = duration !== undefined && duration !== null ? String(duration) : 'default'
    return `nftCollectionMarketSales:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 NftCollectionMarket.volume 缓存键（与 schema 一致）
   * 参数与 graphql.queries NftCollectionMarketVolumeArgs 一致，需带 marketId
   */
  static nftCollectionMarketVolume(
    params: { marketId: string } & NftCollectionMarketVolumeArgs,
  ): string {
    const { marketId, duration } = params
    const normalizedId = (marketId || '').trim().toLowerCase()
    const durationStr = duration !== undefined && duration !== null ? String(duration) : 'default'
    return `nftCollectionMarketVolume:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 NftCollectionMarket.volumePercentChange 缓存键（与 schema 一致）
   * 参数与 graphql.queries NftCollectionMarketVolumePercentChangeArgs 一致，需带 marketId
   */
  static nftCollectionMarketVolumePercentChange(
    params: { marketId: string } & NftCollectionMarketVolumePercentChangeArgs,
  ): string {
    const { marketId, duration } = params
    const normalizedId = (marketId || '').trim().toLowerCase()
    const durationStr = duration !== undefined && duration !== null ? String(duration) : 'default'
    return `nftCollectionMarketVolumePercentChange:${normalizedId}:${durationStr}`
  }

  /**
   * 生成 Transaction Notification 缓存键（CacheLayer.LAYER2）
   * 格式: transactionNotification:chain:address:hash:isBridging
   * 按实际请求解析：chain、address、transactionHash、isBridging 直接来自 Query 参数，仅做大小写规范化
   */
  static transactionNotification(params: QueryTransactionNotificationArgs): string {
    const { chain, address, transactionHash, isBridging } = params
    const normalizedChain = CacheKeyBuilder.normalizeChain(chain)
    const normalizedAddress = (address || '').trim().toLowerCase()
    const normalizedHash = (transactionHash || '').trim().toLowerCase()
    return `transactionNotification:${normalizedChain}:${normalizedAddress}:${normalizedHash}:${
      isBridging || false
    }`
  }

  /**
   * 生成 Query 缓存键（完全使用 graphql.queries 的 Query 类型）
   * 参数类型：QueryCacheKeyParamsUnion（Query 各字段的 QueryCacheKeyParams 联合），无别名
   * Schema: type Query { isV3SubgraphStale, topCollections, ... }
   */
  static query(params: QueryCacheKeyParamsUnion): string {
    switch (params.field) {
      case 'isV3SubgraphStale':
        return CacheKeyBuilder.isV3SubgraphStale(params)
      case 'historicalProtocolVolume':
        return CacheKeyBuilder.historicalProtocolVolume(params)
      case 'dailyProtocolTvl':
        return CacheKeyBuilder.dailyProtocolTvl(params)
      case 'exploreStats':
        return CacheKeyBuilder.exploreStats(params)
      case 'topV3Pools':
        return CacheKeyBuilder.topV3Pools(params)
      case 'topV4Pools':
        return CacheKeyBuilder.topV4Pools(params)
      case 'v3Pool':
        return CacheKeyBuilder.v3Pool(params)
      case 'v4Pool':
        return CacheKeyBuilder.v4Pool(params)
      case 'v3PoolsForTokenPair':
        return CacheKeyBuilder.v3PoolsForTokenPair(params)
      case 'v4PoolsForTokenPair':
        return CacheKeyBuilder.v4PoolsForTokenPair(params)
      case 'v3Transactions':
        return CacheKeyBuilder.v3Transactions(params)
      case 'v4Transactions':
        return CacheKeyBuilder.v4Transactions(params)
      case 'topV2Pairs':
        return CacheKeyBuilder.topV2Pairs(params)
      case 'v2Pair':
        return CacheKeyBuilder.v2Pair(params)
      case 'v2Transactions':
        return CacheKeyBuilder.v2Transactions(params)
      case 'convert':
        return CacheKeyBuilder.convert(params)
      case 'tokens':
        return CacheKeyBuilder.tokens(params)
      case 'token':
        return CacheKeyBuilder.token(params)
      case 'tokenProjects':
        return CacheKeyBuilder.tokenProjects(params)
      case 'searchTokens':
        return CacheKeyBuilder.searchTokens(params)
      case 'portfolios':
        return CacheKeyBuilder.portfolios(params)
      case 'topTokens':
        return CacheKeyBuilder.topTokens(params)
      case 'topCollections':
        return CacheKeyBuilder.topCollections(params)
      case 'nftAssets':
        return CacheKeyBuilder.nftAssets(params)
      case 'nftCollections':
        return CacheKeyBuilder.nftCollections(params)
      case 'nftBalances':
        return CacheKeyBuilder.nftBalances(params)
      case 'nftRoute':
        return CacheKeyBuilder.nftRoute(params)
      case 'nftActivity':
        return CacheKeyBuilder.nftActivity(params)
      case 'nftCollectionBalances':
        return CacheKeyBuilder.nftCollectionBalances(params)
      case 'transactionNotification':
        return CacheKeyBuilder.transactionNotification(params)
      default: {
        const _: never = params
        return ''
      }
    }
  }
}

/**
 * 导出便捷函数（向后兼容）
 */
export function generateCacheKey(queryName: string, variables: Record<string, any> = {}): string {
  return CacheKeyBuilder.generic(queryName, variables)
}

/**
 * 与 schema.ts 类型及查询参数一致的缓存键集合，GraphQL 统一缓存入口。
 * Resolver 通过 context.cacheDataSource.CacheKeys.xxx(params) 得到 key，再 context.cacheDataSource.getCached(key) / setCached(key, value, ttl) / hasCached(key)。
 * 例如：token 用 token({ chain, address })，tokens 用 tokens({ contracts })，tokenProject 用 tokenProject({ projectId })，pools 用 pools({ chain }) 等。
 */
export const CacheKeys = {
  normalizeChain: CacheKeyBuilder.normalizeChain,
  token: CacheKeyBuilder.token,
  tokens: CacheKeyBuilder.tokens,
  tokenProject: CacheKeyBuilder.tokenProject,
  tokenProjectTokens: CacheKeyBuilder.tokenProjectTokens,
  tokenProjectMarkets: CacheKeyBuilder.tokenProjectMarkets,
  topV3Pools: CacheKeyBuilder.topV3Pools,
  topV2Pairs: CacheKeyBuilder.topV2Pairs,
  topV4Pools: CacheKeyBuilder.topV4Pools,
  v2Transactions: CacheKeyBuilder.v2Transactions,
  v3Transactions: CacheKeyBuilder.v3Transactions,
  v4Transactions: CacheKeyBuilder.v4Transactions,
  tokenV2Transactions: CacheKeyBuilder.tokenV2Transactions,
  tokenV3Transactions: CacheKeyBuilder.tokenV3Transactions,
  tokenV4Transactions: CacheKeyBuilder.tokenV4Transactions,
  topTokens: CacheKeyBuilder.topTokens,
  topCollections: CacheKeyBuilder.topCollections,
  tokenMarket: CacheKeyBuilder.tokenMarket,
  tokenFeeData: CacheKeyBuilder.tokenFeeData,
  tokenProtectionInfo: CacheKeyBuilder.tokenProtectionInfo,
  tokenPrice: CacheKeyBuilder.tokenPrice,
  tokenPriceHistory: CacheKeyBuilder.tokenPriceHistory,
  tokenMarketHistoricalTvl: CacheKeyBuilder.tokenMarketHistoricalTvl,
  tokenMarketHistoricalVolume: CacheKeyBuilder.tokenMarketHistoricalVolume,
  tokenMarketOhlc: CacheKeyBuilder.tokenMarketOhlc,
  tokenMarketPriceHighLow: CacheKeyBuilder.tokenMarketPriceHighLow,
  tokenMarketPriceHistory: CacheKeyBuilder.tokenMarketPriceHistory,
  tokenMarketPricePercentChange: CacheKeyBuilder.tokenMarketPricePercentChange,
  tokenMarketVolume: CacheKeyBuilder.tokenMarketVolume,
  tokenProjectMarketPriceHighLow: CacheKeyBuilder.tokenProjectMarketPriceHighLow,
  tokenProjectMarketPriceHistory: CacheKeyBuilder.tokenProjectMarketPriceHistory,
  tokenProjectMarketPricePercentChange: CacheKeyBuilder.tokenProjectMarketPricePercentChange,
  v4RewardsCampaign: CacheKeyBuilder.v4RewardsCampaign,
  currency: CacheKeyBuilder.currency,
  exchangeRate: CacheKeyBuilder.exchangeRate,
  tokenlist: CacheKeyBuilder.tokenlist,
  pools: CacheKeyBuilder.pools,
  poolData: CacheKeyBuilder.poolData,
  metaToken: CacheKeyBuilder.metaToken,
  metaPool: CacheKeyBuilder.metaPool,
  transactions: CacheKeyBuilder.transactions,
  feeData: CacheKeyBuilder.feeData,
  nftCollections: CacheKeyBuilder.nftCollections,
  nfts: CacheKeyBuilder.nfts,
  rewards: CacheKeyBuilder.rewards,
  protectionInfo: CacheKeyBuilder.protectionInfo,
  protocolVolume: CacheKeyBuilder.protocolVolume,
  historicalTVL: CacheKeyBuilder.historicalTVL,
  historicalPrice: CacheKeyBuilder.historicalPrice,
  historicalProtocolStats: CacheKeyBuilder.historicalProtocolStats,
  // 新增的方法
  v2Pair: CacheKeyBuilder.v2Pair,
  v2PairTotalLiquidityPercentChange24h: CacheKeyBuilder.v2PairTotalLiquidityPercentChange24h,
  v2PairCumulativeVolume: CacheKeyBuilder.v2PairCumulativeVolume,
  v2PairHistoricalVolume: CacheKeyBuilder.v2PairHistoricalVolume,
  v2PairPriceHistory: CacheKeyBuilder.v2PairPriceHistory,
  v2PairTransactions: CacheKeyBuilder.v2PairTransactions,
  v3Pool: CacheKeyBuilder.v3Pool,
  v3PoolCumulativeVolume: CacheKeyBuilder.v3PoolCumulativeVolume,
  v3PoolHistoricalVolume: CacheKeyBuilder.v3PoolHistoricalVolume,
  v3PoolPriceHistory: CacheKeyBuilder.v3PoolPriceHistory,
  v3PoolTicks: CacheKeyBuilder.v3PoolTicks,
  v3PoolTransactions: CacheKeyBuilder.v3PoolTransactions,
  v4Pool: CacheKeyBuilder.v4Pool,
  v4PoolCumulativeVolume: CacheKeyBuilder.v4PoolCumulativeVolume,
  v4PoolHistoricalVolume: CacheKeyBuilder.v4PoolHistoricalVolume,
  v4PoolPriceHistory: CacheKeyBuilder.v4PoolPriceHistory,
  v4PoolTicks: CacheKeyBuilder.v4PoolTicks,
  v4PoolTransactions: CacheKeyBuilder.v4PoolTransactions,
  iPoolCumulativeVolume: CacheKeyBuilder.iPoolCumulativeVolume,
  iPoolHistoricalVolume: CacheKeyBuilder.iPoolHistoricalVolume,
  iPoolPriceHistory: CacheKeyBuilder.iPoolPriceHistory,
  iPoolTransactions: CacheKeyBuilder.iPoolTransactions,
  v3PoolsForTokenPair: CacheKeyBuilder.v3PoolsForTokenPair,
  v4PoolsForTokenPair: CacheKeyBuilder.v4PoolsForTokenPair,
  poolsForPair: CacheKeyBuilder.poolsForPair,
  v3PoolsForPair: CacheKeyBuilder.v3PoolsForPair,
  v2PairsForPair: CacheKeyBuilder.v2PairsForPair,
  swappableTokens: CacheKeyBuilder.swappableTokens,
  swappableTokensByRequest: CacheKeyBuilder.swappableTokensByRequest,
  swappableTokensNative: CacheKeyBuilder.swappableTokensNative,
  isV3SubgraphStale: CacheKeyBuilder.isV3SubgraphStale,
  portfolios: CacheKeyBuilder.portfolios,
  convert: CacheKeyBuilder.convert,
  query: CacheKeyBuilder.query,
  mutation: CacheKeyBuilder.mutation,
  subscription: CacheKeyBuilder.subscription,
  subscriptionOnAssetActivity: CacheKeyBuilder.subscriptionOnAssetActivity,
  mutationAssetActivity: CacheKeyBuilder.mutationAssetActivity,
  mutationHeartbeat: CacheKeyBuilder.mutationHeartbeat,
  mutationUnsubscribe: CacheKeyBuilder.mutationUnsubscribe,
  portfolioAssetActivities: CacheKeyBuilder.portfolioAssetActivities,
  portfolioTokensTotalDenominatedValueChange:
    CacheKeyBuilder.portfolioTokensTotalDenominatedValueChange,
  exploreStats: CacheKeyBuilder.exploreStats,
  cacheKeyMatchesExploreStatsChainId: CacheKeyBuilder.cacheKeyMatchesExploreStatsChainId,
  protocolStats: CacheKeyBuilder.protocolStats,
  tokenRankings: CacheKeyBuilder.tokenRankings,
  searchTokens: CacheKeyBuilder.searchTokens,
  getPair: CacheKeyBuilder.getPair,
  getPool: CacheKeyBuilder.getPool,
  getRewards: CacheKeyBuilder.getRewards,
  getPosition: CacheKeyBuilder.getPosition,
  listPositions: CacheKeyBuilder.listPositions,
  listPools: CacheKeyBuilder.listPools,
  tokenProjects: CacheKeyBuilder.tokenProjects,
  historicalProtocolVolume: CacheKeyBuilder.historicalProtocolVolume,
  dailyProtocolTvl: CacheKeyBuilder.dailyProtocolTvl,
  nftAssets: CacheKeyBuilder.nftAssets,
  nftBalances: CacheKeyBuilder.nftBalances,
  nftRoute: CacheKeyBuilder.nftRoute,
  nftActivity: CacheKeyBuilder.nftActivity,
  nftCollectionBalances: CacheKeyBuilder.nftCollectionBalances,
  nftAssetListings: CacheKeyBuilder.nftAssetListings,
  nftCollectionMarkets: CacheKeyBuilder.nftCollectionMarkets,
  nftCollectionMarketFloorPricePercentChange:
    CacheKeyBuilder.nftCollectionMarketFloorPricePercentChange,
  nftCollectionMarketMarketplaces: CacheKeyBuilder.nftCollectionMarketMarketplaces,
  nftCollectionMarketSales: CacheKeyBuilder.nftCollectionMarketSales,
  nftCollectionMarketVolume: CacheKeyBuilder.nftCollectionMarketVolume,
  nftCollectionMarketVolumePercentChange: CacheKeyBuilder.nftCollectionMarketVolumePercentChange,
  transactionNotification: CacheKeyBuilder.transactionNotification,
  trmScreen: CacheKeyBuilder.trmScreen,
  logoUri: CacheKeyBuilder.logoUri,
  blockInfo: CacheKeyBuilder.blockInfo,
  gasPrice: CacheKeyBuilder.gasPrice,
  dns: CacheKeyBuilder.dns,
  dnsHealth: CacheKeyBuilder.dnsHealth,
  image: CacheKeyBuilder.image,
  IMAGE: CacheKeyBuilder.image,
  imageContent: CacheKeyBuilder.imageContent,
  // 工具方法
  generic: CacheKeyBuilder.generic,
  parse: CacheKeyBuilder.parse,
  validate: CacheKeyBuilder.validate,
  getLayer: CacheKeyBuilder.getLayer,
  isType: CacheKeyBuilder.isType,
  isLayer: CacheKeyBuilder.isLayer,
}
