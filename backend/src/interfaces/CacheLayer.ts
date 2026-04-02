/**
 * Cache Layer Enum and Utilities
 *
 * Defines the cache layer types for multi-tier caching strategy.
 *
 * ⚠️ 重要说明：此文件中的 "Layer1", "Layer2", "Layer3" 指的是缓存层级（CacheLayer），
 * 不是区块链网络层级（NetworkLayer）。这两个是完全不同的概念：
 *
 * - CacheLayer（缓存层级）：
 *   - LAYER1: 基础数据缓存（Token 实体、Chain 配置等长期缓存，使用 LRU 内存缓存）
 *   - LAYER2: 查询结果缓存（Token 查询、Pool 列表等中期缓存，使用 Node.js 内存缓存）
 *   - LAYER3: 市场数据缓存（价格、交易量等短期缓存，存储在 Redis）
 *   - Multi: 多层缓存（同时使用多个缓存层级）
 *
 * - NetworkLayer（区块链网络层级）：
 *   - L1: 基础层区块链（如 Ethereum、Polygon）
 *   - L2: 二层网络（如 Arbitrum、Base、Soneium）
 *   - 注意：NetworkLayer 只有 L1 和 L2，没有 L3
 *
 * @module interfaces/CacheLayer
 * @since v1.0.0
 */

/**
 * Cache Layer Enum
 *
 * Defines the cache layer types for multi-tier caching strategy.
 * These layers represent different caching strategies and storage locations,
 * NOT blockchain network layers (NetworkLayer).
 */
export enum CacheLayer {
  /** Layer 1: 基础数据缓存 - LRU 内存缓存（Token 实体、Chain 配置等长期缓存） */
  LAYER1 = 'layer1',
  /** Layer 2: 查询结果缓存 - Node.js 内存缓存（Token 查询、Pool 列表等中期缓存） */
  LAYER2 = 'layer2',
  /** Layer 3: 市场数据缓存 - Redis 缓存（价格、交易量等短期缓存） */
  LAYER3 = 'layer3',
  /** Multi: 多层缓存 - 同时使用多个缓存层级 */
  Multi = 'multi',
  // Aliases for backward compatibility
  /** @deprecated 使用 CacheLayer.LAYER1 代替 */
  Layer1 = 'layer1',
  /** @deprecated 使用 CacheLayer.LAYER2 代替 */
  Layer2 = 'layer2',
  /** @deprecated 使用 CacheLayer.LAYER3 代替 */
  Layer3 = 'layer3',
}

/**
 * Cache Layer 配置信息
 */
export interface CacheLayerInfo {
  /** 缓存层级 */
  layer: CacheLayer
  /** 层级名称（用于显示） */
  name: string
  /** 层级描述 */
  description: string
  /** 存储位置 */
  storage: 'LRU Memory' | 'Node.js Memory' | 'Redis' | 'Multi'
  /** 典型用途 */
  typicalUse: string[]
  /** 典型 TTL 范围（秒） */
  typicalTTL: { min: number; max: number }
}

/**
 * Cache Layer 配置映射（基础配置，不包括向后兼容的别名）
 */
const CACHE_LAYER_INFO_BASE: Record<string, CacheLayerInfo> = {
  [CacheLayer.LAYER1]: {
    layer: CacheLayer.LAYER1,
    name: 'Layer 1 (基础数据缓存)',
    description: 'Token 实体、Chain 配置等长期缓存',
    storage: 'LRU Memory',
    typicalUse: ['token:chain:address', 'tokenProject:chain:address', 'chain配置'],
    typicalTTL: { min: 3000, max: 36000 }, // 50分钟到10小时
  },
  [CacheLayer.LAYER2]: {
    layer: CacheLayer.LAYER2,
    name: 'Layer 2 (查询结果缓存)',
    description: 'Token 查询、Pool 列表等中期缓存',
    storage: 'Node.js Memory',
    typicalUse: ['topV3Pools', 'topV2Pairs', 'transactions', 'tokenProjects查询'],
    typicalTTL: { min: 600, max: 3000 }, // 10分钟到50分钟
  },
  [CacheLayer.LAYER3]: {
    layer: CacheLayer.LAYER3,
    name: 'Layer 3 (市场数据缓存)',
    description: 'TokenMarket 价格、交易量等短期缓存',
    storage: 'Redis',
    typicalUse: ['tokenMarket', 'tokenFeeData', 'price', 'market数据'],
    typicalTTL: { min: 30, max: 600 }, // 30秒到10分钟
  },
  [CacheLayer.Multi]: {
    layer: CacheLayer.Multi,
    name: 'Multi (多层缓存)',
    description: '同时使用多个缓存层级',
    storage: 'Multi',
    typicalUse: ['需要跨层缓存的场景'],
    typicalTTL: { min: 0, max: 0 }, // 根据具体层级决定
  },
}

/**
 * 从缓存键中提取缓存层级（CacheLayer）
 *
 * 注意：这是缓存层级判断，不是区块链网络层级（NetworkLayer）判断
 *
 * 缓存层级映射关系（基于 server/src/types 中的类型定义）：
 * - LAYER1: 基础数据缓存
 *   - Token (对应 LocalTokenDataSource 的基础字段)
 *   - TokenProject (对应 TokenProject 类型)
 *   - ChainConfig
 * - LAYER2: 查询结果缓存
 *   - V2Pair, V3Pool, V4Pool (对应 LocalPoolDataSource)
 *   - PoolTransaction (对应 PoolTransaction 类型)
 *   - Portfolio (对应 LocalPortfolioDataSource)
 *   - Token 列表查询 (topTokens, tokenProjects, tokens)
 * - LAYER3: 市场数据缓存
 *   - TokenMarket (对应 TokenMarket 类型)
 *   - TokenFeeData (对应 FeeData 类型)
 *   - Price, PriceHistory
 *
 * @param key - 缓存键（如 'token:chain:address', 'topV3Pools:chain:first'）
 * @returns 缓存层级（CacheLayer）
 *
 * @example
 * ```typescript
 * getCacheLayerFromKey('token:1:0x123') // 返回 CacheLayer.LAYER1 (对应 Token 类型)
 * getCacheLayerFromKey('v3Pool:1:0x123') // 返回 CacheLayer.LAYER2 (对应 V3Pool 类型)
 * getCacheLayerFromKey('tokenMarket:layer3:1:0x123:USD') // 返回 CacheLayer.LAYER3 (对应 TokenMarket 类型)
 * ```
 */
export function getCacheLayerFromKey(key: string): CacheLayer {
  if (!key || typeof key !== 'string') {
    return CacheLayer.Multi
  }

  // ============================================
  // CacheLayer.LAYER3: 市场数据缓存
  // 对应类型: TokenMarket, FeeData (来自 server/src/types/dataSource.types.ts)
  // ============================================
  if (
    key.includes(':layer3:') ||
    // TokenMarket 类型 (对应 TokenMarket 接口)
    key.startsWith('tokenMarket:') ||
    // TokenFeeData (对应 FeeData 接口)
    key.startsWith('tokenFeeData:') ||
    // Price 相关 (TokenMarket.price)
    key.startsWith('price:') ||
    key.startsWith('priceHistory:') ||
    // FeeData 类型
    key.startsWith('feeData:') ||
    // 兜底检查（避免误判）
    (key.includes('tokenMarket') && !key.includes('tokenProjects')) ||
    (key.includes('tokenFeeData') && !key.includes('tokenProjects'))
  ) {
    return CacheLayer.LAYER3
  }

  // ============================================
  // CacheLayer.LAYER2: 查询结果缓存
  // 对应类型: V2Pair, V3Pool, V4Pool, PoolTransaction, Portfolio (来自 server/src/types)
  // ============================================
  if (
    key.includes(':layer2:') ||
    // Pool 类型 (对应 LocalPoolDataSource, V2Pair, V3Pool, V4Pool)
    key.startsWith('v2Pair:') ||
    key.startsWith('v2PairCumulativeVolume:') ||
    key.startsWith('v2PairHistoricalVolume:') ||
    key.startsWith('v2PairPriceHistory:') ||
    key.startsWith('v2PairTransactions:') ||
    key.startsWith('v2PairTotalLiquidityPercentChange24h:') ||
    key.startsWith('v3Pool:') ||
    key.startsWith('v4Pool:') ||
    key.startsWith('topV3Pools:') ||
    key.startsWith('topV2Pairs:') ||
    key.startsWith('topV4Pools:') ||
    key.startsWith('v3PoolsForTokenPair:') ||
    key.startsWith('v4PoolsForTokenPair:') ||
    key.startsWith('v3PoolsForPair:') ||
    key.startsWith('v2PairsForPair:') ||
    key.startsWith('poolsForPair:') ||
    key.startsWith('poolData:') ||
    key.startsWith('pools:') ||
    // PoolTransaction 类型 (对应 PoolTransaction)
    key.startsWith('v2Transactions:') ||
    key.startsWith('v3Transactions:') ||
    key.startsWith('v4Transactions:') ||
    key.startsWith('transactions:') ||
    // Portfolio 类型 (对应 LocalPortfolioDataSource)
    key.startsWith('portfolios:') ||
    // Token 列表查询 (查询结果，不是基础数据)
    key.startsWith('tokenProjects:') ||
    key.startsWith('tokenProjectTokens:') || // TokenProject.tokens 查询结果（格式: tokenProjectTokens:tokens:projectId）
    key.startsWith('tokenProject:tokens:') || // 向后兼容：旧格式
    key.startsWith('topTokens:') ||
    key.startsWith('swappableTokens:') ||
    key.startsWith('tokenlist:') ||
    // 其他查询结果
    key.startsWith('convert:') ||
    key.startsWith('isV3SubgraphStale:') ||
    key.startsWith('historicalProtocolVolume:') ||
    key.startsWith('exploreStats:') ||
    key.startsWith('image:') ||
    key.startsWith('v4RewardsCampaign:') ||
    key.startsWith('currency:') ||
    key.startsWith('nftCollections:') ||
    key.startsWith('nfts:') ||
    key.startsWith('rewards:') ||
    key.startsWith('protectionInfo:') ||
    key.startsWith('protocolVolume:') ||
    key.startsWith('historicalTVL:') ||
    key.startsWith('historicalPrice:') ||
    key.startsWith('historicalProtocolStats:') ||
    key.startsWith('subgraphMeta:') ||
    // 兜底检查（避免误判）
    (key.includes('topV') && !key.includes('tokenMarket')) ||
    (key.includes('Transactions') && !key.includes('tokenMarket')) ||
    (key.includes('transactions') && !key.includes('tokenMarket')) ||
    ((key.includes('Pool') || key.includes('pool')) && !key.includes('tokenMarket') && !key.startsWith('token:'))
  ) {
    return CacheLayer.LAYER2
  }

  // ============================================
  // CacheLayer.LAYER1: 基础数据缓存
  // 对应类型: Token, TokenProject (来自 server/src/types/dataSource.types.ts)
  // ============================================
  if (
    key.includes(':layer1:') ||
    // Token 类型 (对应 LocalTokenDataSource 的基础字段)
    key.startsWith('token:') ||
    // TokenProject 类型 (对应 TokenProject 接口，但不包括 tokenProjectTokens: 和 tokenProject:tokens: 查询结果)
    (key.startsWith('tokenProject:') && !key.startsWith('tokenProjectTokens:') && !key.startsWith('tokenProject:tokens:')) ||
    // Native Token Project
    key.startsWith('nativeTokenProject:')
  ) {
    return CacheLayer.LAYER1
  }

  // 默认返回 Multi
  return CacheLayer.Multi
}

/**
 * 判断缓存键是否为 CacheLayer.LAYER1
 *
 * @param key - 缓存键
 * @returns 是否为 CacheLayer.LAYER1
 */
export function isLayer1Key(key: string): boolean {
  return getCacheLayerFromKey(key) === CacheLayer.LAYER1
}

/**
 * 判断缓存键是否为 CacheLayer.LAYER2
 *
 * @param key - 缓存键
 * @returns 是否为 CacheLayer.LAYER2
 */
export function isLayer2Key(key: string): boolean {
  return getCacheLayerFromKey(key) === CacheLayer.LAYER2
}

/**
 * 判断缓存键是否为 CacheLayer.LAYER3
 *
 * @param key - 缓存键
 * @returns 是否为 CacheLayer.LAYER3
 */
export function isLayer3Key(key: string): boolean {
  return getCacheLayerFromKey(key) === CacheLayer.LAYER3
}

/**
 * 获取缓存层级信息
 *
 * 注意：向后兼容的别名（Layer1, Layer2, Layer3）会映射到对应的主要枚举值
 *
 * @param layer - 缓存层级
 * @returns 缓存层级信息
 */
export function getCacheLayerInfo(layer: CacheLayer): CacheLayerInfo {
  // 处理向后兼容的别名
  const normalizedLayer =
    layer === CacheLayer.Layer1
      ? CacheLayer.LAYER1
      : layer === CacheLayer.Layer2
        ? CacheLayer.LAYER2
        : layer === CacheLayer.Layer3
          ? CacheLayer.LAYER3
          : layer

  return CACHE_LAYER_INFO_BASE[normalizedLayer] || CACHE_LAYER_INFO_BASE[CacheLayer.Multi]
}

/**
 * 验证缓存层级是否有效
 *
 * @param layer - 要验证的缓存层级
 * @returns 是否为有效的缓存层级
 */
export function isValidCacheLayer(layer: unknown): layer is CacheLayer {
  return typeof layer === 'string' && Object.values(CacheLayer).includes(layer as CacheLayer)
}

/**
 * 获取所有缓存层级（不包括向后兼容的别名）
 *
 * @returns 所有主要缓存层级数组
 */
export function getAllCacheLayers(): CacheLayer[] {
  return [CacheLayer.LAYER1, CacheLayer.LAYER2, CacheLayer.LAYER3, CacheLayer.Multi]
}

/**
 * 获取所有需要 Redis 的缓存层级
 *
 * @returns 需要 Redis 的缓存层级数组
 */
export function getRedisCacheLayers(): CacheLayer[] {
  return [CacheLayer.LAYER2, CacheLayer.LAYER3]
}

/**
 * 获取所有内存缓存的缓存层级
 *
 * @returns 使用内存缓存的缓存层级数组
 */
export function getMemoryCacheLayers(): CacheLayer[] {
  return [CacheLayer.LAYER1, CacheLayer.LAYER2]
}

/**
 * 判断缓存层级是否需要 Redis
 *
 * @param layer - 缓存层级
 * @returns 是否需要 Redis
 */
export function requiresRedis(layer: CacheLayer): boolean {
  return getRedisCacheLayers().includes(layer)
}

/**
 * 判断缓存层级是否使用内存缓存
 *
 * @param layer - 缓存层级
 * @returns 是否使用内存缓存
 */
export function usesMemoryCache(layer: CacheLayer): boolean {
  return getMemoryCacheLayers().includes(layer)
}

/**
 * 格式化缓存层级名称（用于日志和显示）
 *
 * @param layer - 缓存层级
 * @returns 格式化的层级名称
 */
export function formatCacheLayerName(layer: CacheLayer): string {
  const info = getCacheLayerInfo(layer)
  return `${layer} (${info.name})`
}
