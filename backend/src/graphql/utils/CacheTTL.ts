/**
 * Unified Cache TTL Configuration
 *
 * Provides a centralized TTL configuration for all cache types across the application.
 * Query 根级别键的 TTL 与 CacheKeyBuilder.query / SUPPORTED_QUERY_FIELD_KEYS 对齐：
 * 使用 CacheKeys.query({ field, ...params }) 构建示例键，getTTLByKeySync 按键前缀匹配与 resolveFieldCache / cacheWarmup / CacheCleanupManager 一致的键。
 *
 * ⚠️ 重要说明：此文件中的缓存层级（CacheLayer）与区块链网络层级（NetworkLayer）是不同的概念：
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
 * @module utils/CacheTTL
 * @since v1.0.0
 */

import { CacheLayer, getCacheLayerFromKey } from '../../interfaces/CacheLayer.js'
import { TIME_INTERVALS } from '../../services/time-helpers/index.js'
import { Chain } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { CacheKeys, CURRENCY_ETH_BUNDLE_KEY } from './CacheKeyBuilder.js'

/**
 * Cache TTL Presets (in milliseconds)
 * 缓存 TTL 预设值（毫秒）
 * 与 server/env.example、env.defaults 中的 *_CACHE_TTL 默认值对齐；服务配置以本文件为默认来源，env 覆盖。
 */
export const TTL_PRESETS = {
  /** 30秒 - 用于 Quote 等短期缓存（与 QUOTE_SERVICE_CACHE_TTL 一致） */
  THIRTY_SECONDS: 30 * TIME_INTERVALS.SECOND,
  /** 1分钟 - 用于路由结果等短期缓存（与 ROUTE_CACHE_TTL 一致） */
  ONE_MINUTE: TIME_INTERVALS.MINUTE,
  /** 2分钟 - 用于列表/仓位/配对等高频变化数据（与 LIST_POOLS_CACHE_TTL 等默认一致） */
  TWO_MINUTES: 2 * TIME_INTERVALS.MINUTE,
  /** 5分钟 - 用于实时数据 */
  VERY_SHORT: 5 * TIME_INTERVALS.MINUTE,
  /** 15分钟 - 用于频繁变化的数据 */
  SHORT: 15 * TIME_INTERVALS.MINUTE,
  /** 30分钟 - 用于一般数据 */
  MEDIUM: 30 * TIME_INTERVALS.MINUTE,
  /** 1小时 - 用于稳定数据 */
  LONG: 1 * TIME_INTERVALS.HOUR,
  /** 24小时 - 用于静态数据 */
  VERY_LONG: 24 * TIME_INTERVALS.HOUR,
  /**
   * 7天 — 与 apps/web/functions/utils/cache.ts 中 OG meta 的 Cache-Control max-age=604800 对齐：
   * 边缘 Worker 可将 explore token/pool 的 meta HTML 缓存一周，后端对同源 GraphQL（Query.token / v3Pool / v2Pair 等）的缓存 TTL 应至少覆盖该周期，避免边缘仍持有 HTML 而 API 层已视为过期。
   */
  ONE_WEEK: 7 * 24 * TIME_INTERVALS.HOUR,
} as const

/**
 * Unified Cache TTL Configuration
 * 统一的缓存 TTL 配置（毫秒）
 *
 * 所有缓存类型的 TTL 配置都集中在这里，确保一致性。
 * 默认值在此定义；各服务可通过 env（如 EXPLORE_STATS_CACHE_TTL）覆盖，服务 config 以本 CACHE_TTL 为默认来源。
 * 键名与 CacheKeyBuilder / CacheCleanupManager 的 cacheType 及 prefix 一致。
 */
export const CACHE_TTL = {
  // ============================================
  // Layer 1: 基础数据缓存（长期缓存）
  // ============================================

  /**
   * Token 基础信息缓存（CacheLayer.LAYER1）
   * 格式: Token:chain:address（CacheKeyTypeEnum），与 CacheKeys.token / Query.token 一致
   * TTL 与前端 explore meta Worker 的 max-age=604800 对齐，见 TTL_PRESETS.ONE_WEEK
   */
  TOKEN: TTL_PRESETS.ONE_WEEK,

  /**
   * TokenProject 缓存（CacheLayer.LAYER1）
   * 格式: tokenProject:chain:address 或 tokenProject:projectId
   * 与前端 OG（logo 等）缓存周期对齐：ONE_WEEK
   */
  TOKEN_PROJECT: TTL_PRESETS.ONE_WEEK,

  /**
   * Native Token Project 缓存（CacheLayer.LAYER1）
   * 原生代币的 Project 信息；与边缘 meta 一周缓存对齐
   */
  NATIVE_TOKEN_PROJECT: TTL_PRESETS.ONE_WEEK,

  // ============================================
  // Layer 2: 查询结果缓存（中期缓存）
  // ============================================

  /**
   * Token Projects 列表缓存（CacheLayer.LAYER2）
   * 格式: tokenProjects:contracts:...，与 CacheKeys.query({ field: 'tokenProjects', ... }) 一致
   */
  TOKEN_PROJECTS:
    getTTLByKeySync(
      CacheKeys.query({
        field: 'tokenProjects',
        contracts: [{ chain: Chain.Ethereum as Chain, address: '0x123...' }],
      }),
    ) ?? TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Top V3 Pools 缓存（CacheLayer.LAYER2）
   * 格式: topV3Pools:chain:first:10
   */
  POOL_LIST: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Top V2 Pairs 缓存（CacheLayer.LAYER2）
   * 格式: topV2Pairs:chain:first:10
   */
  V2_PAIRS_LIST: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Top V4 Pools 缓存（CacheLayer.LAYER2）
   * 格式: topV4Pools:chain:first:10
   */
  V4_POOLS_LIST: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Transactions 缓存（CacheLayer.LAYER2）
   * 格式: v2Transactions/v3Transactions/v4Transactions:...，与 CacheKeys.query({ field: 'v2Transactions', ... }) 一致
   */
  TRANSACTIONS:
    getTTLByKeySync(
      CacheKeys.query({ field: 'v2Transactions', chain: Chain.Ethereum as Chain, first: 20 }),
    ) ?? TTL_PRESETS.SHORT, // 15分钟

  /**
   * TokenProject 下的 Tokens 列表缓存（CacheLayer.LAYER2）
   * 格式: tokenProject:tokens:projectId
   * 延长至 1 小时，减少 TokenProject.tokens 的 cache MISS 与重复计算
   */
  TOKEN_PROJECT_TOKENS: TTL_PRESETS.LONG, // 1小时

  /**
   * TokenProject Markets 缓存（CacheLayer.LAYER2）
   * 格式: tokenProjectMarkets:projectId:currencies:USD,ETH
   * 对应 GraphQL schema: markets(currencies: [Currency!]!): [TokenProjectMarket]
   * 市场数据变化频率中等，使用与 TOKEN_PROJECT_TOKENS 相同的 TTL
   */
  TOKEN_PROJECT_MARKETS: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * NFT Collections 缓存（CacheLayer.LAYER2）
   * 格式: nftCollections:chain:filter:addresses:addr1,addr2:nameQuery:query
   * NFT 集合数据变化频率中等，使用与 EXPLORE_STATS 相同的 TTL
   */
  NFT_COLLECTIONS: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * TRM Screen 缓存（CacheLayer.LAYER2）
   * 格式: trmScreen:address
   * 地址风险筛查结果，风险状态变化频率低，使用较长的 TTL
   */
  TRM_SCREEN: TTL_PRESETS.LONG, // 1小时

  /**
   * Portfolios 缓存（CacheLayer.LAYER2）
   * 格式: portfolios:ownerAddresses:...:chains:...
   * 投资组合数据，包含余额和资产信息，变化频率中等，使用中等 TTL
   */
  PORTFOLIOS: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Exchange Rate 缓存（CacheLayer.LAYER2）
   * 格式: exchangeRate:fromCurrency:toCurrency
   * 货币汇率转换缓存，汇率变化相对较慢，使用中等 TTL
   */
  EXCHANGE_RATE: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Currency Bundle 缓存（CacheLayer.LAYER2）
   * 格式: currency:ETH（ETH 价格，与 schema Currency(ETH)、前端 address: 'ETH' 对齐；供 convert derivedETH 路径使用）
   * 与 convert、前端 PollingInterval.Slow 对齐，5 分钟
   */
  BUNDLE: TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * Convert 查询缓存（CacheLayer.LAYER2）
   * 格式: convert:from:...:to:...[ :chain:...][ :address:...]，与 CacheKeyBuilder.convert 一致；仅 chain 时不含 address
   * 与 cacheWarmup / QueryResolver.convert 使用同一 TTL；getTTLByKeySync('convert:...') 返回本值
   */
  CONVERT: TTL_PRESETS.VERY_SHORT, // 5分钟，行情层短期缓存

  /**
   * Conversion Proxy 响应缓存（CacheLayer.LAYER2）
   * 用于外部 URL 代理响应（Twitter/Reddit/Google Ads）；内部货币换算走 convertDataApiService，不在此缓存
   * 与 conversionProxyConfig.cacheTTL 默认值统一
   */
  CONVERSION_PROXY: TTL_PRESETS.SHORT, // 15分钟

  // ============================================
  // Layer 3: 市场数据缓存（短期缓存，Redis）
  // ============================================

  /**
   * Token Market 数据缓存（CacheLayer.LAYER3 - Redis）
   * 格式: tokenMarket:layer3:chain:address:USD（字段级，非 Query 根）；原生代币 address 为空（GraphQL 约定）
   */
  TOKEN_MARKET:
    getTTLByKeySync(
      CacheKeys.tokenMarket({
        chain: Chain.Ethereum as Chain,
        address: '0x123...',
        currency: Currency.Usd,
      }),
    ) ?? TTL_PRESETS.SHORT, // 15分钟

  /**
   * Token Fee Data 缓存（CacheLayer.LAYER3 - Redis）
   * 格式: tokenFeeData:layer3:chain:address（字段级，非 Query 根）
   */
  TOKEN_FEE_DATA:
    getTTLByKeySync(
      CacheKeys.tokenFeeData({ chain: Chain.Ethereum as Chain, address: '0x123...' }),
    ) ?? TTL_PRESETS.LONG, // 1小时

  /**
   * Token Protection Info 缓存（CacheLayer.LAYER3）
   * 格式: tokenProtectionInfo:layer3:chain:address（字段级，非 Query 根）
   */
  TOKEN_PROTECTION_INFO:
    getTTLByKeySync(
      CacheKeys.tokenProtectionInfo({ chain: Chain.Ethereum as Chain, address: '0x123...' }),
    ) ?? TTL_PRESETS.LONG, // 1小时

  /**
   * Token Price 缓存（CacheLayer.LAYER3 - Redis）
   * 格式: price:layer3:chain:address:USD
   */
  TOKEN_PRICE:
    getTTLByKeySync(
      CacheKeys.tokenPrice({ chain: Chain.Ethereum as Chain, address: '0x123...' }),
    ) ?? TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * Token Price History 缓存（CacheLayer.LAYER3 - Redis）
   * 格式: priceHistory:layer3:chain:address:USD:duration
   */
  TOKEN_PRICE_HISTORY:
    getTTLByKeySync(
      CacheKeys.tokenPriceHistory({ chain: Chain.Ethereum as Chain, address: '0x123...' }),
    ) ?? TTL_PRESETS.SHORT, // 15分钟

  /**
   * Token Price History 过期仍可用的 TTL（API 失败时使用过期缓存）
   */
  TOKEN_PRICE_HISTORY_STALE: TTL_PRESETS.LONG, // 1小时

  /**
   * Token Market / Market Cap / FDV 过期仍可用的 TTL（API 失败时使用过期缓存）
   */
  TOKEN_MARKET_STALE: TTL_PRESETS.SHORT * 6, // 90分钟（TOKEN_MARKET 的 6 倍）

  // ============================================
  // 其他缓存类型
  // ============================================

  /**
   * Pool Data 缓存（单个 Pool 的详细信息）
   * 格式: v3Pool:chain:address / v2Pair:chain:address 等
   * TTL 与 apps/web/functions explore pool meta 的 Worker 缓存（max-age=604800）对齐
   */
  POOL_DATA: TTL_PRESETS.ONE_WEEK,

  /**
   * V4 Pool Data 缓存（单个 V4 Pool 的详细信息）
   * 格式: v4Pool:chain:poolId
   * 与边缘 OG 周期对齐（ONE_WEEK）；若需更短新鲜度可再通过 env / 专用预设覆盖
   */
  V4_POOL_DATA: TTL_PRESETS.ONE_WEEK,

  /**
   * V2Pair 字段级解析器缓存（与 explore pool meta 一周周期对齐，同 POOL_DATA）
   * 键前缀：v2PairCumulativeVolume: | v2PairHistoricalVolume: | v2PairPriceHistory: | v2PairTransactions: | v2PairTotalLiquidityPercentChange24h:
   * 由 CacheKeys 生成；getTTLByKeySync 对上述前缀返回本 TTL
   */
  V2_PAIR_FIELD: TTL_PRESETS.ONE_WEEK,

  /**
   * V4 Rewards Campaign 缓存
   * 格式: v4RewardsCampaign:chain:poolId
   */
  V4_REWARDS_CAMPAIGN: 5 * TIME_INTERVALS.MINUTE, // 5分钟

  /**
   * V4 Pool Cumulative Volume 缓存
   * 格式: v4PoolCumulativeVolume:chain:poolId:duration
   * 成交量数据变化频率较高，使用较短的缓存时间
   */
  V4_POOL_CUMULATIVE_VOLUME: TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * V4 Pool Liquidity Change 24h 缓存
   * 格式: v4PoolLiquidityChange24h:chain:poolId
   * 流动性变化数据变化频率较高，使用较短的缓存时间
   */
  V4_POOL_LIQUIDITY_CHANGE_24H: TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * Protocol Volume 缓存
   */
  PROTOCOL_VOLUME: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Protocol Stats 缓存（CacheLayer.LAYER2）
   * 格式: protocolStats:chainId
   * 协议统计数据（TVL、交易量等），变化频率中等，使用中等 TTL
   */
  PROTOCOL_STATS: TTL_PRESETS.VERY_SHORT, // 5分钟（与配置中的默认值一致）

  /**
   * Explore Stats 缓存（CacheLayer.LAYER2）
   * 格式: exploreStats:chainId
   * Explore Stats 包含 top pools 和 tokens，数据变化频率中等，使用中等 TTL
   */
  EXPLORE_STATS: TTL_PRESETS.MEDIUM, // 30分钟（与配置中的默认值一致）

  /**
   * Top Tokens 缓存（CacheLayer.LAYER2）
   * 格式: topTokens:chain:page:pageSize:orderBy
   * Top Tokens 列表缓存，数据变化频率中等
   */
  TOP_TOKENS: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Swappable Tokens 缓存（CacheLayer.LAYER2）
   * 格式: swappableTokens:tokenInChainId:tokenIn（与前端 React Query key [TradingApi, path, { tokenIn, tokenInChainId }] 一致）
   * 与 services/routeCacheTTL.getSwappableTokensTTLMs() 一致；swappableTokensService 通过该 getter 取 TTL。
   */
  SWAPPABLE_TOKENS: TTL_PRESETS.MEDIUM, // 30分钟

  /**
   * Token Rankings 缓存（CacheLayer.LAYER2）
   * 格式: tokenRankings:chainId:limit
   */
  TOKEN_RANKINGS: TTL_PRESETS.VERY_SHORT, // 5分钟（与配置中的默认值一致）

  /**
   * Explore Stats 聚合「全部网络」缓存（chainId=ALL_NETWORKS 时使用，减轻聚合请求压力）
   * 默认比单链更长（1 小时），可通过 EXPLORE_STATS_CACHE_TTL_ALL_NETWORKS 覆盖
   */
  EXPLORE_STATS_ALL_NETWORKS: TTL_PRESETS.LONG, // 1小时

  /**
   * Protocol Stats 聚合「全部网络」缓存（chainId=ALL_NETWORKS 时使用）
   * 默认比单链更长（15 分钟），可通过 PROTOCOL_STATS_CACHE_TTL_ALL_NETWORKS 覆盖
   */
  PROTOCOL_STATS_ALL_NETWORKS: TTL_PRESETS.SHORT, // 15分钟

  /**
   * Token Rankings 聚合「全部网络」缓存（chainId=ALL_NETWORKS 时使用）
   * 默认比单链更长（15 分钟），可通过 TOKEN_RANKINGS_CACHE_TTL_ALL_NETWORKS 覆盖
   */
  TOKEN_RANKINGS_ALL_NETWORKS: TTL_PRESETS.SHORT, // 15分钟

  /**
   * Search Tokens 缓存（CacheLayer.LAYER2）
   * 格式: searchTokens:searchQuery:chainIds:page:size
   */
  SEARCH_TOKENS: TTL_PRESETS.TWO_MINUTES, // 2分钟（与 SEARCH_TOKENS_CACHE_TTL 默认一致）

  /**
   * Daily Protocol TVL 缓存（CacheLayer.LAYER2）
   * 格式: dailyProtocolTvl:chain:version
   */
  DAILY_PROTOCOL_TVL: TTL_PRESETS.VERY_SHORT, // 5分钟（与 PROTOCOL_STATS 一致）

  /**
   * NFT Assets 缓存（CacheLayer.LAYER2）
   * 格式: nftAssets:chain:address:orderBy:asc:filter:after:first
   */
  NFT_ASSETS: TTL_PRESETS.MEDIUM, // 30分钟（与 NFT_COLLECTIONS 一致）

  /**
   * NFT Balances 缓存（CacheLayer.LAYER2）
   * 格式: nftBalances:ownerAddress:chains:filter:after:first
   */
  NFT_BALANCES: TTL_PRESETS.MEDIUM, // 30分钟（与 NFT_COLLECTIONS 一致）

  /**
   * NFT Route 缓存（CacheLayer.LAYER2）
   * 格式: nftRoute:chain:senderAddress:nftTrades:tokenTrades
   */
  NFT_ROUTE: TTL_PRESETS.VERY_SHORT, // 5分钟（路由信息变化频繁）

  /**
   * NFT Activity 缓存（CacheLayer.LAYER2）
   * 格式: nftActivity:chain:filter:after:first
   */
  NFT_ACTIVITY: TTL_PRESETS.SHORT, // 15分钟（活动数据变化频率中等）

  /**
   * NFT Collection Balances 缓存（CacheLayer.LAYER2）
   * 格式: nftCollectionBalances:chain:ownerAddress:after:first
   */
  NFT_COLLECTION_BALANCES: TTL_PRESETS.MEDIUM, // 30分钟（与 NFT_COLLECTIONS 一致）

  /**
   * Transaction Notification 缓存（CacheLayer.LAYER2）
   * 格式: transactionNotification:chain:address:hash:isBridging
   */
  TRANSACTION_NOTIFICATION: TTL_PRESETS.SHORT, // 15分钟（交易通知数据变化频率中等）

  /**
   * Quote Service 缓存（毫秒）
   * 用于 quote 结果短期缓存；与 quoteServiceConfig.cacheTTL 默认值一致，env 可覆盖。
   */
  QUOTE_SERVICE_CACHE: TTL_PRESETS.THIRTY_SECONDS, // 30秒

  /**
   * Route 缓存（毫秒）
   * 用于多跳/路由结果缓存；与 quoteServiceConfig.routeCacheTTL 默认值一致，env 可覆盖。
   */
  ROUTE_CACHE: TTL_PRESETS.ONE_MINUTE, // 60秒

  /**
   * Route 缓存（实时池场景，毫秒）
   * 使用链上刷新池状态时写入路由缓存的 TTL，短于 ROUTE_CACHE，保证报价新鲜度与缓存收益平衡。
   */
  ROUTE_CACHE_LIVE: 15 * TIME_INTERVALS.SECOND, // 15秒

  /**
   * Graph Pool 缓存（quoteService.multihop 按 chainId 缓存的本地图池 TTL，毫秒）
   * 用于 getLocalGraphPoolsForChain 与 getCachedBlockNumberForChain，与 routeCacheTTL.getGraphPoolCacheTTLMs 统一。
   */
  /** 多跳图池：与 route TTL 同量级（生产 routing 不会每 30s 重建全链池图）；env GRAPH_POOL_CACHE_TTL 可覆盖 */
  GRAPH_POOL: TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * Get Pair 缓存（CacheLayer.LAYER2）
   * 格式: getPair:chainId:pairAddress 或 getPair:chainId:token0Address:token1Address
   */
  GET_PAIR: TTL_PRESETS.TWO_MINUTES, // 2分钟（与 GET_PAIR_CACHE_TTL 默认一致）

  /**
   * Get Pool 缓存（CacheLayer.LAYER2）
   * 格式: getPool:chainId:poolId:protocolVersion
   */
  GET_POOL: TTL_PRESETS.TWO_MINUTES,

  /**
   * Get Rewards 缓存（CacheLayer.LAYER2）
   * 格式: getRewards:walletAddress:sortedChainIds:reload（与 proto GetRewardsRequest 一致）
   */
  GET_REWARDS: TTL_PRESETS.VERY_SHORT, // 5分钟（与 GET_REWARDS_CACHE_TTL 默认一致）

  /**
   * Get Position 缓存（CacheLayer.LAYER2）
   * 格式: getPosition:owner:chainId:protocolVersion:tokenId 或 getPosition:owner:chainId:protocolVersion:pairAddress
   */
  GET_POSITION: TTL_PRESETS.TWO_MINUTES, // 2分钟（与 GET_POSITION_CACHE_TTL 默认一致）

  /**
   * List Positions 缓存（CacheLayer.LAYER2）
   * 格式: listPositions:owner:chainIds:protocolVersions:positionStatuses:pageSize:pageToken:includeHidden
   */
  LIST_POSITIONS: TTL_PRESETS.TWO_MINUTES, // 2分钟（与 LIST_POSITIONS_CACHE_TTL 默认一致）

  /**
   * List Pools 缓存（CacheLayer.LAYER2）
   * 格式: listPools:token0:token1:chainIds:protocolVersions:pageSize:pageToken
   */
  LIST_POOLS: TTL_PRESETS.TWO_MINUTES, // 2分钟（与 LIST_POOLS_CACHE_TTL 默认一致）

  /**
   * Subgraph Meta 缓存
   */
  SUBGRAPH_META: 10 * TIME_INTERVALS.MINUTE, // 10分钟（100分钟在旧代码中，调整为10分钟）

  /**
   * Local Tokens 缓存（localDataService.ts）
   */
  LOCAL_TOKENS: 5 * TIME_INTERVALS.MINUTE, // 5分钟

  /**
   * Logo URI 缓存（CacheLayer.LAYER2）
   * 格式: logoURI:url:<encoded-url>
   * 用于图片代理服务的缓存，与数据源中的 logoURI 字段保持一致
   * 图片内容很少变化，使用较长的 TTL
   */
  LOGO_URI: TTL_PRESETS.VERY_LONG, // 24小时

  /**
   * Image 对象缓存（CacheLayer.LAYER2）
   * 格式: image:url:<encoded-url> 或 image:id:<id>
   * 用于缓存完整的 Image 对象（包含 id, url, dimensions），避免重复计算
   * Image 对象很少变化，使用与 LOGO_URI 相同的 TTL
   */
  IMAGE: TTL_PRESETS.VERY_LONG, // 24小时（与 LOGO_URI 保持一致）

  /**
   * TokenList 文件缓存（imageProxy 等读取 tokenlist.json 的内存缓存 TTL）
   * 与 routes/imageProxy 的 tokenlist 刷新间隔统一
   */
  TOKENLIST: TTL_PRESETS.VERY_SHORT, // 5分钟

  /**
   * Block Info 缓存（CacheLayer.LAYER2）
   * 格式: blockInfo:chainId
   * 区块信息（区块号和区块时间戳），变化频率很高，使用很短的 TTL
   */
  BLOCK_INFO: 5 * TIME_INTERVALS.SECOND, // 5秒（区块信息变化频繁）

  /**
   * Gas Price 缓存（CacheLayer.LAYER2）
   * 格式: gasPrice:chainId
   * 用于 quoteService.blockchain 的 getGasPrice，gas 价格变化频繁
   */
  GAS_PRICE: 10 * TIME_INTERVALS.SECOND, // 10秒

  /**
   * Quote 专用 Token 信息回退缓存（quoteService.blockchain getTokenInfo 失败时的回退值）
   * 格式: quote:tokenInfo:chainId:address，与 TOKEN 语义一致但键前缀不同
   */
  QUOTE_TOKEN_FALLBACK: 5 * TIME_INTERVALS.MINUTE, // 5分钟（失败 token 避免重复查询）

  /**
   * DNS 解析结果缓存（dnsUtils 使用），与 dnsUtils.DNS_RESULT_CACHE_TTL_SECONDS 一致
   * 格式: DNS:hostname
   */
  DNS: 600 * TIME_INTERVALS.SECOND, // 10分钟

  /**
   * Meta Token 缓存（与 apps/web/functions/utils/cache.ts 对应）
   * 格式: meta:token:NETWORK:address
   */
  META_TOKEN: TTL_PRESETS.ONE_WEEK,

  /**
   * Meta Pool 缓存（与 apps/web/functions/utils/cache.ts 对应）
   * 格式: meta:pool:NETWORK:address
   */
  META_POOL: TTL_PRESETS.ONE_WEEK,

  /** @deprecated 使用 TOKEN_MARKET 代替 */
  MARKET:
    getTTLByKeySync(
      CacheKeys.tokenMarket({
        chain: Chain.Ethereum as Chain,
        address: '0x123...',
        currency: Currency.Usd,
      }),
    ) ?? TTL_PRESETS.SHORT, // 15分钟
} as const

/**
 * Image 缓存清理相关的辅助常量
 * 由 CacheCleanupManager 等模块使用，避免它们直接依赖 unified-cache-config.ts
 */
export const IMAGE_CLEANUP_INTERVAL_MS = 5 * TIME_INTERVALS.MINUTE // 默认 5 分钟

export const IMAGE_CLEANUP_BATCH_SIZE = 100 // 默认每批 100 条

/** DNS 缓存清理间隔（与 DNS TTL 10 分钟对齐，每 5 分钟清理一次过期项） */
export const DNS_CLEANUP_INTERVAL_MS = 5 * TIME_INTERVALS.MINUTE

/**
 * Get TTL in milliseconds
 * 获取 TTL（毫秒）
 */
export function getTTL(key: keyof typeof CACHE_TTL): number {
  return CACHE_TTL[key]
}

/**
 * Get TTL in seconds
 * 获取 TTL（秒）
 */
export function getTTLInSeconds(key: keyof typeof CACHE_TTL): number {
  return Math.floor(CACHE_TTL[key] / 1000)
}

/**
 * Get TTL by cache layer
 * 根据缓存层级获取 TTL
 */
export function getTTLByLayer(layer: CacheLayer, cacheType?: string): number {
  switch (layer) {
    case CacheLayer.LAYER1:
      // 基础数据缓存：使用较长的 TTL
      if (cacheType === 'token') {
        return CACHE_TTL.TOKEN
      }
      if (cacheType === 'tokenProject') {
        return CACHE_TTL.TOKEN_PROJECT
      }
      return TTL_PRESETS.LONG // 默认 1小时

    case CacheLayer.LAYER2:
      // 查询结果缓存：使用中等的 TTL
      if (cacheType === 'poolList') {
        return CACHE_TTL.POOL_LIST
      }
      if (cacheType === 'nftCollections') {
        return CACHE_TTL.NFT_COLLECTIONS
      }
      if (cacheType === 'transactions') {
        return CACHE_TTL.TRANSACTIONS
      }
      if (cacheType === 'portfolios') {
        return CACHE_TTL.PORTFOLIOS
      }
      if (cacheType === 'protocolStats') {
        return CACHE_TTL.PROTOCOL_STATS
      }
      if (cacheType === 'exploreStats') {
        return CACHE_TTL.EXPLORE_STATS
      }
      if (cacheType === 'topTokens') {
        return CACHE_TTL.TOP_TOKENS
      }
      if (cacheType === 'swappableTokens') {
        return CACHE_TTL.SWAPPABLE_TOKENS
      }
      if (cacheType === 'tokenProjects') {
        return CACHE_TTL.TOKEN_PROJECTS
      }
      if (cacheType === 'tokenRankings') {
        return CACHE_TTL.TOKEN_RANKINGS
      }
      if (cacheType === 'searchTokens') {
        return CACHE_TTL.SEARCH_TOKENS
      }
      if (cacheType === 'getPair') {
        return CACHE_TTL.GET_PAIR
      }
      if (cacheType === 'getPool') {
        return CACHE_TTL.GET_POOL
      }
      if (cacheType === 'getRewards') {
        return CACHE_TTL.GET_REWARDS
      }
      if (cacheType === 'getPosition') {
        return CACHE_TTL.GET_POSITION
      }
      if (cacheType === 'listPositions') {
        return CACHE_TTL.LIST_POSITIONS
      }
      if (cacheType === 'listPools') {
        return CACHE_TTL.LIST_POOLS
      }
      if (cacheType === 'image') {
        return CACHE_TTL.IMAGE
      }
      return TTL_PRESETS.MEDIUM // 默认 30分钟

    case CacheLayer.LAYER3:
      // 市场数据缓存：使用较短的 TTL
      if (cacheType === 'tokenMarket') {
        return CACHE_TTL.TOKEN_MARKET
      }
      if (cacheType === 'tokenPrice') {
        return CACHE_TTL.TOKEN_PRICE
      }
      if (cacheType === 'tokenFeeData') {
        return CACHE_TTL.TOKEN_FEE_DATA
      }
      if (cacheType === 'tokenProtectionInfo') {
        return CACHE_TTL.TOKEN_PROTECTION_INFO
      }
      return TTL_PRESETS.SHORT // 默认 15分钟

    default:
      return TTL_PRESETS.MEDIUM // 默认 30分钟
  }
}

/**
 * Get TTL by cache key
 * 根据缓存键获取 TTL
 */
export async function getTTLByKey(key: string): Promise<number> {
  // 动态导入 CacheKeyBuilder 来解析缓存键（避免循环依赖）
  const { CacheKeys } = await import('./CacheKeyBuilder.js')
  const parsed = CacheKeys.parse(key)

  // 根据缓存键类型和层级确定 TTL
  if (parsed.type === 'token' && parsed.layer === CacheLayer.LAYER1) {
    return CACHE_TTL.TOKEN
  }
  if (parsed.type === 'tokenProject' && parsed.layer === CacheLayer.LAYER1) {
    return CACHE_TTL.TOKEN_PROJECT
  }
  if (
    parsed.type === 'topV3Pools' ||
    parsed.type === 'topV2Pairs' ||
    parsed.type === 'topV4Pools'
  ) {
    return CACHE_TTL.POOL_LIST
  }
  if (
    parsed.type === 'v2Transactions' ||
    parsed.type === 'v3Transactions' ||
    parsed.type === 'v4Transactions'
  ) {
    return CACHE_TTL.TRANSACTIONS
  }
  if (parsed.type === 'tokenMarket' || parsed.type === 'price') {
    return CACHE_TTL.TOKEN_MARKET
  }
  if (parsed.type === 'tokenFeeData') {
    return CACHE_TTL.TOKEN_FEE_DATA
  }
  if (parsed.type === 'tokenProtectionInfo') {
    return CACHE_TTL.TOKEN_PROTECTION_INFO
  }
  if (parsed.type === 'topTokens') {
    return CACHE_TTL.TOP_TOKENS
  }
  if (parsed.type === 'swappableTokens') {
    return CACHE_TTL.SWAPPABLE_TOKENS
  }
  if (parsed.type === 'tokenProjects') {
    return CACHE_TTL.TOKEN_PROJECTS
  }
  if (parsed.type === 'nftCollections') {
    return CACHE_TTL.NFT_COLLECTIONS
  }
  if (parsed.type === 'logoURI') {
    return CACHE_TTL.LOGO_URI
  }
  // 向后兼容
  if (parsed.type === 'imageUrl') {
    return CACHE_TTL.LOGO_URI
  }
  if (parsed.type === 'image') {
    return CACHE_TTL.IMAGE
  }
  if (parsed.type === 'tokenRankings') {
    return CACHE_TTL.TOKEN_RANKINGS
  }
  if (parsed.type === 'searchTokens') {
    return CACHE_TTL.SEARCH_TOKENS
  }
  if (parsed.type === 'getPair') {
    return CACHE_TTL.GET_PAIR
  }
  if (parsed.type === 'getPool') {
    return CACHE_TTL.GET_POOL
  }
  if (parsed.type === 'getRewards') {
    return CACHE_TTL.GET_REWARDS
  }
  if (parsed.type === 'getPosition') {
    return CACHE_TTL.GET_POSITION
  }
  if (parsed.type === 'listPositions') {
    return CACHE_TTL.LIST_POSITIONS
  }
  if (parsed.type === 'listPools') {
    return CACHE_TTL.LIST_POOLS
  }
  if (parsed.type === 'protocolStats') {
    return CACHE_TTL.PROTOCOL_STATS
  }
  if (parsed.type === 'exploreStats') {
    return CACHE_TTL.EXPLORE_STATS
  }
  if (parsed.type === 'blockInfo') {
    return CACHE_TTL.BLOCK_INFO
  }

  // 根据层级返回默认 TTL
  return getTTLByLayer(parsed.layer)
}

/**
 * Get TTL by cache key (synchronous version, simple key pattern matching)
 * 根据缓存键获取 TTL（同步版本，简单的键模式匹配）
 *
 * 匹配约定：本函数中的 key.startsWith(前缀) 须与 CacheKeyBuilder 生成的键首段一致；
 * 新增 CacheKeys.xxx() 方法或键格式变更时，须同步在此处添加或调整对应分支。CACHE_TYPE_TO_KEY_PREFIX 与 CACHE_TTL 键名一致。
 */
export function getTTLByKeySync(key: string): number {
  // 简单的字符串匹配，避免异步导入
  // Query.token 键为 Token:CHAIN:address（GraphQLTypename）；须排除 Token:tokens:（TokenProject.tokens）
  if (
    (key.startsWith('token:') || (key.startsWith('Token:') && !key.startsWith('Token:tokens:'))) &&
    !key.includes('tokenMarket') &&
    !key.includes('tokenFeeData')
  ) {
    return CACHE_TTL.TOKEN
  }
  // TokenProject.markets 键格式: tokenProjectMarkets:CHAIN:ADDRESS:currencies:USD,ETH（CacheKeyTypeEnum.TOKEN_PROJECT_MARKETS = GraphQLTypename.TokenProjectMarket）
  if (key.startsWith('tokenProjectMarkets:') || key.startsWith('TokenProjectMarket:')) {
    return CACHE_TTL.TOKEN_PROJECT_MARKETS
  }
  // TokenProject.tokens 键格式: Token:tokens:CHAIN:ADDRESS（CacheKeyTypeEnum.TOKEN_PROJECT_TOKENS = GraphQLTypename.Token）
  if (key.startsWith('tokenProjectTokens:') || key.startsWith('Token:tokens:')) {
    return CACHE_TTL.TOKEN_PROJECT_TOKENS
  }
  if (key.startsWith('tokenProject:') && !key.includes('tokens:') && !key.includes('markets:')) {
    // 原生代币：tokenProject:chain: 格式（address 为空），使用 24h TTL
    const afterPrefix = key.slice('tokenProject:'.length)
    const lastColonIdx = afterPrefix.lastIndexOf(':')
    const addressPart = lastColonIdx >= 0 ? afterPrefix.slice(lastColonIdx + 1) : ''
    if (addressPart === '') {
      return CACHE_TTL.NATIVE_TOKEN_PROJECT
    }
    // 普通代币：tokenProject:chain:address 格式，使用 1h TTL
    return CACHE_TTL.TOKEN_PROJECT
  }
  if (key.startsWith('v4Pool:')) {
    return CACHE_TTL.V4_POOL_DATA
  }
  if (
    key.startsWith('v2PairCumulativeVolume:') ||
    key.startsWith('v2PairHistoricalVolume:') ||
    key.startsWith('v2PairPriceHistory:') ||
    key.startsWith('v2PairTransactions:') ||
    key.startsWith('v2PairTotalLiquidityPercentChange24h:')
  ) {
    return CACHE_TTL.V2_PAIR_FIELD
  }
  if (key.startsWith('v2Pair:') || key.startsWith('v3Pool:')) {
    return CACHE_TTL.POOL_DATA
  }
  if (key.startsWith('v3PoolTicks:')) {
    return TTL_PRESETS.MEDIUM
  }
  if (
    key.startsWith('topV3Pools:') ||
    key.startsWith('topV2Pairs:') ||
    key.startsWith('topV4Pools:')
  ) {
    return CACHE_TTL.POOL_LIST
  }
  if (key.startsWith('v3PoolsForTokenPair:') || key.startsWith('v4PoolsForTokenPair:')) {
    return CACHE_TTL.POOL_LIST
  }
  if (key.startsWith('isV3SubgraphStale:')) {
    return CACHE_TTL.SUBGRAPH_META
  }
  if (key.startsWith('historicalProtocolVolume:')) {
    return CACHE_TTL.PROTOCOL_VOLUME
  }
  if (key.startsWith('convert:')) {
    return CACHE_TTL.CONVERT
  }
  if (key.startsWith('route:')) {
    return CACHE_TTL.ROUTE_CACHE
  }
  if (key.startsWith('exchangeRate:')) {
    return CACHE_TTL.EXCHANGE_RATE
  }
  if (key === CURRENCY_ETH_BUNDLE_KEY || key.startsWith('currency:')) {
    return CACHE_TTL.BUNDLE
  }
  if (key.startsWith('portfolios:')) {
    return CACHE_TTL.PORTFOLIOS
  }
  if (key.startsWith('topCollections:')) {
    return CACHE_TTL.NFT_COLLECTIONS
  }
  if (key.startsWith('tokens:')) {
    return TTL_PRESETS.MEDIUM
  }
  if (
    key.startsWith('v2Transactions:') ||
    key.startsWith('v3Transactions:') ||
    key.startsWith('v4Transactions:')
  ) {
    // 避免在 CACHE_TTL 初始化期间访问未定义的属性，这里直接使用预设 TTL
    return TTL_PRESETS.SHORT
  }
  // Token Price / Price History 键由 CacheKeys.tokenPrice / tokenPriceHistory 生成（前缀为 Amount / TimestampedAmount + layer3）
  if (key.startsWith('Amount:layer3:')) {
    return TTL_PRESETS.VERY_SHORT // 5分钟，与 CACHE_TTL.TOKEN_PRICE 默认一致
  }
  if (key.startsWith('TimestampedAmount:layer3:')) {
    return TTL_PRESETS.SHORT // 15分钟，与 CACHE_TTL.TOKEN_PRICE_HISTORY 默认一致
  }
  if (key.startsWith('tokenMarketOhlc:')) {
    return TTL_PRESETS.SHORT
  }
  if (key.startsWith('TokenMarket:') && key.includes(':ohlc:')) {
    return TTL_PRESETS.SHORT
  }
  if (key.includes('tokenMarket:') || key.includes('price:')) {
    return TTL_PRESETS.SHORT
  }
  if (key.includes('tokenFeeData:')) {
    // 避免在 CACHE_TTL 初始化期间访问未定义的属性，这里直接使用预设 TTL
    return TTL_PRESETS.LONG
  }
  if (key.includes('tokenProtectionInfo:')) {
    // 避免在 CACHE_TTL 初始化期间访问未定义的属性，这里直接使用预设 TTL
    return TTL_PRESETS.LONG
  }
  if (key.startsWith('topTokens:')) {
    return CACHE_TTL.TOP_TOKENS
  }
  if (key.startsWith('swappableTokens:')) {
    return CACHE_TTL.SWAPPABLE_TOKENS
  }
  if (key.startsWith('tokenProjects:')) {
    // 避免在 CACHE_TTL 初始化期间访问未定义的属性，这里直接使用预设 TTL
    return TTL_PRESETS.MEDIUM
  }
  if (key.startsWith('nftCollections:')) {
    return CACHE_TTL.NFT_COLLECTIONS
  }
  if (key.startsWith('logoURI:')) {
    return CACHE_TTL.LOGO_URI
  }
  if (key.startsWith('Image:') || key.startsWith('image:')) {
    return CACHE_TTL.IMAGE
  }
  if (key.startsWith('tokenRankings:ALL_NETWORKS:')) {
    return CACHE_TTL.TOKEN_RANKINGS_ALL_NETWORKS
  }
  if (key.startsWith('tokenRankings:')) {
    return CACHE_TTL.TOKEN_RANKINGS
  }
  if (key.startsWith('searchTokens:')) {
    return CACHE_TTL.SEARCH_TOKENS
  }
  if (key.startsWith('getPair:')) {
    return CACHE_TTL.GET_PAIR
  }
  if (key.startsWith('getPool:')) {
    return CACHE_TTL.GET_POOL
  }
  if (key.startsWith('getRewards:')) {
    return CACHE_TTL.GET_REWARDS
  }
  // CacheKeyBuilder.getPosition / listPositions 均生成前缀 "position:"（见 CacheKeyBuilder 注释）
  if (key.startsWith('position:')) {
    return CACHE_TTL.GET_POSITION
  }
  if (key.startsWith('getPosition:')) {
    return CACHE_TTL.GET_POSITION
  }
  if (key.startsWith('listPositions:')) {
    return CACHE_TTL.LIST_POSITIONS
  }
  if (key.startsWith('listPools:')) {
    return CACHE_TTL.LIST_POOLS
  }
  if (key.startsWith('protocolStats:ALL_NETWORKS')) {
    return CACHE_TTL.PROTOCOL_STATS_ALL_NETWORKS
  }
  if (key.startsWith('protocolStats:')) {
    return CACHE_TTL.PROTOCOL_STATS
  }
  if (key.startsWith('exploreStats:ALL_NETWORKS')) {
    return CACHE_TTL.EXPLORE_STATS_ALL_NETWORKS
  }
  if (key.startsWith('exploreStats:')) {
    return CACHE_TTL.EXPLORE_STATS
  }
  if (key.startsWith('blockInfo:')) {
    return CACHE_TTL.BLOCK_INFO
  }
  if (key.startsWith('gasPrice:')) {
    return CACHE_TTL.GAS_PRICE
  }
  if (key.startsWith('quote:tokenInfo:')) {
    return CACHE_TTL.TOKEN
  }
  if (key.startsWith('DNS:')) {
    return CACHE_TTL.DNS
  }
  if (key.startsWith('meta:token:')) {
    return CACHE_TTL.META_TOKEN
  }
  if (key.startsWith('meta:pool:')) {
    return CACHE_TTL.META_POOL
  }
  if (key.startsWith('dailyProtocolTvl:')) {
    return CACHE_TTL.DAILY_PROTOCOL_TVL
  }
  if (key.startsWith('nftAssets:')) {
    return CACHE_TTL.NFT_ASSETS
  }
  if (key.startsWith('nftBalances:')) {
    return CACHE_TTL.NFT_BALANCES
  }
  if (key.startsWith('nftRoute:')) {
    return CACHE_TTL.NFT_ROUTE
  }
  if (key.startsWith('nftActivity:')) {
    return CACHE_TTL.NFT_ACTIVITY
  }
  if (key.startsWith('nftCollectionBalances:')) {
    return CACHE_TTL.NFT_COLLECTION_BALANCES
  }
  if (key.startsWith('transactionNotification:')) {
    return CACHE_TTL.TRANSACTION_NOTIFICATION
  }
  if (key.startsWith('conversionProxy:')) {
    return CACHE_TTL.CONVERSION_PROXY
  }

  // 根据层级返回默认 TTL（使用 getCacheLayerFromKey）
  const layer = getCacheLayerFromKey(key)
  return getTTLByLayer(layer)
}

/**
 * Convert milliseconds to seconds
 * 将毫秒转换为秒
 */
export function msToSeconds(ms: number): number {
  return Math.floor(ms / 1000)
}

/**
 * Convert seconds to milliseconds
 * 将秒转换为毫秒
 */
export function secondsToMs(seconds: number): number {
  return seconds * 1000
}

/**
 * Export all TTL configurations
 * 导出所有 TTL 配置
 */
export default {
  CACHE_TTL,
  TTL_PRESETS,
  getTTL,
  getTTLInSeconds,
  getTTLByLayer,
  getTTLByKey,
  getTTLByKeySync,
  msToSeconds,
  secondsToMs,
}
