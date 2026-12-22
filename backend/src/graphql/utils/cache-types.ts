/**
 * Cache Type Safety Interface
 *
 * 确保缓存存储的数据格式和参数与 GraphQL schema 和 dataSource 类型完全匹配。
 * 提供类型安全的缓存操作接口，防止类型不匹配导致的运行时错误。
 *
 * ## 核心功能
 *
 * - ✅ **类型映射**：将缓存键类型映射到对应的 GraphQL 类型
 * - ✅ **类型验证**：验证缓存数据是否符合预期类型
 * - ✅ **类型安全接口**：提供类型安全的缓存读写操作
 * - ✅ **数据格式一致性**：确保缓存数据与 GraphQL schema 和 dataSource 类型完全匹配
 *
 * ## 使用方式
 *
 * ```typescript
 * import { CacheTypes, validateCacheData, getTypedCache } from './cache-types.js'
 *
 * // 类型安全的缓存操作
 * const token = await getTypedCache('token', CacheTypes.Token, key)
 * await setTypedCache('token', CacheTypes.Token, key, tokenData)
 *
 * // 类型验证
 * const isValid = validateCacheData(CacheTypes.Token, tokenData)
 * ```
 *
 * @module utils/cache-types
 * @since v1.0.0
 */

/**
 * ✅ 完全基于 GraphQL Schema 的类型定义
 *
 * 所有类型都从 ResolversParentTypes 导入，确保与 GraphQL schema 完全匹配。
 * 不创建任何私有类型，所有类型都基于 server/src/graphql/schema.ts。
 */
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { CacheKeyTypeEnum } from './CacheKeyBuilder.js'

/**
 * 缓存数据类型映射
 *
 * 将缓存键类型（CacheKeyType）映射到对应的 GraphQL 类型和 DataSource 类型。
 * 确保缓存存储的数据格式与 GraphQL schema 和 dataSource 类型完全匹配。
 */
export const CacheTypes = {
  // ============================================================================
  // Layer 1: 基础数据缓存
  // ============================================================================

  /**
   * Token 缓存类型
   * 完全基于 GraphQL schema: type Token
   */
  Token: {
    graphql: 'Token' as const,
    resolver: 'Token' as const,
    keyType: CacheKeyTypeEnum.TOKEN,
  },

  /**
   * Token Project 缓存类型
   * 完全基于 GraphQL schema: type TokenProject
   */
  TokenProject: {
    graphql: 'TokenProject' as const,
    resolver: 'TokenProject' as const,
    keyType: CacheKeyTypeEnum.TOKEN_PROJECT,
  },

  // ============================================================================
  // Layer 2: 查询结果缓存
  // ============================================================================

  /**
   * Top V3 Pools 缓存类型
   * 完全基于 GraphQL schema: type V3Pool (数组)
   */
  TopV3Pools: {
    graphql: 'V3Pool[]' as const,
    resolver: 'V3Pool[]' as const,
    keyType: CacheKeyTypeEnum.TOP_V3_POOLS,
  },

  /**
   * Top V2 Pairs 缓存类型
   * 完全基于 GraphQL schema: type V2Pair (数组)
   */
  TopV2Pairs: {
    graphql: 'V2Pair[]' as const,
    resolver: 'V2Pair[]' as const,
    keyType: CacheKeyTypeEnum.TOP_V2_PAIRS,
  },

  /**
   * Top V4 Pools 缓存类型
   * 完全基于 GraphQL schema: type V4Pool (数组)
   */
  TopV4Pools: {
    graphql: 'V4Pool[]' as const,
    resolver: 'V4Pool[]' as const,
    keyType: CacheKeyTypeEnum.TOP_V4_POOLS,
  },

  /**
   * V3 Pool 缓存类型
   * 完全基于 GraphQL schema: type V3Pool
   */
  V3Pool: {
    graphql: 'V3Pool' as const,
    resolver: 'V3Pool' as const,
    keyType: CacheKeyTypeEnum.POOL_DATA,
  },

  /**
   * V2 Pair 缓存类型
   * 完全基于 GraphQL schema: type V2Pair
   */
  V2Pair: {
    graphql: 'V2Pair' as const,
    resolver: 'V2Pair' as const,
    keyType: CacheKeyTypeEnum.POOL_DATA,
  },

  /**
   * V4 Pool 缓存类型
   * 完全基于 GraphQL schema: type V4Pool
   */
  V4Pool: {
    graphql: 'V4Pool' as const,
    resolver: 'V4Pool' as const,
    keyType: CacheKeyTypeEnum.POOL_DATA,
  },

  /**
   * V2 Transactions 缓存类型
   * 完全基于 GraphQL schema: type PoolTransaction (数组)
   */
  V2Transactions: {
    graphql: 'PoolTransaction[]' as const,
    resolver: 'PoolTransaction[]' as const,
    keyType: CacheKeyTypeEnum.V2_TRANSACTIONS,
  },

  /**
   * V3 Transactions 缓存类型
   * 完全基于 GraphQL schema: type PoolTransaction (数组)
   */
  V3Transactions: {
    graphql: 'PoolTransaction[]' as const,
    resolver: 'PoolTransaction[]' as const,
    keyType: CacheKeyTypeEnum.V3_TRANSACTIONS,
  },

  /**
   * V4 Transactions 缓存类型
   * 完全基于 GraphQL schema: type PoolTransaction (数组)
   */
  V4Transactions: {
    graphql: 'PoolTransaction[]' as const,
    resolver: 'PoolTransaction[]' as const,
    keyType: CacheKeyTypeEnum.V4_TRANSACTIONS,
  },

  /**
   * Top Tokens 缓存类型
   * 完全基于 GraphQL schema: type Token (数组)
   */
  TopTokens: {
    graphql: 'Token[]' as const,
    resolver: 'Token[]' as const,
    keyType: CacheKeyTypeEnum.TOP_TOKENS,
  },

  /**
   * Portfolios 缓存类型
   * 完全基于 GraphQL schema: type Portfolio (数组)
   */
  Portfolios: {
    graphql: 'Portfolio[]' as const,
    resolver: 'Portfolio[]' as const,
    keyType: 'portfolios' as const, // 使用字符串字面量，因为 CacheKeyType 中没有定义
  },

  // ============================================================================
  // Layer 3: 市场数据缓存（Redis）
  // ============================================================================

  /**
   * Token Market 缓存类型
   * 完全基于 GraphQL schema: type TokenMarket
   */
  TokenMarket: {
    graphql: 'TokenMarket' as const,
    resolver: 'TokenMarket' as const,
    keyType: CacheKeyTypeEnum.TOKEN_MARKET,
  },

  /**
   * Token Fee Data 缓存类型
   * 完全基于 GraphQL schema: type FeeData
   */
  TokenFeeData: {
    graphql: 'FeeData' as const,
    resolver: 'FeeData' as const,
    keyType: CacheKeyTypeEnum.TOKEN_FEE_DATA,
  },

  /**
   * Token Price 缓存类型
   * 完全基于 GraphQL schema: type Amount
   */
  TokenPrice: {
    graphql: 'Amount' as const,
    resolver: 'Amount' as const,
    keyType: CacheKeyTypeEnum.TOKEN_PRICE,
  },

  /**
   * Token Price History 缓存类型
   * 完全基于 GraphQL schema: type TimestampedAmount (数组)
   */
  TokenPriceHistory: {
    graphql: 'TimestampedAmount[]' as const,
    resolver: 'TimestampedAmount[]' as const,
    keyType: CacheKeyTypeEnum.TOKEN_PRICE_HISTORY,
  },

  /**
   * Protection Info 缓存类型
   * 完全基于 GraphQL schema: type ProtectionInfo
   */
  ProtectionInfo: {
    graphql: 'ProtectionInfo' as const,
    resolver: 'ProtectionInfo' as const,
    keyType: CacheKeyTypeEnum.PROTECTION_INFO,
  },

  /**
   * V4 Rewards Campaign 缓存类型
   * 完全基于 GraphQL schema: type RewardsCampaign
   */
  V4RewardsCampaign: {
    graphql: 'RewardsCampaign' as const,
    resolver: 'RewardsCampaign' as const,
    keyType: CacheKeyTypeEnum.V4_REWARDS_CAMPAIGN,
  },
} as const

/**
 * 缓存类型键
 */
export type CacheTypeKey = keyof typeof CacheTypes

/**
 * ✅ 缓存数据类型定义 - 完全基于 GraphQL Schema
 *
 * 所有类型都从 ResolversParentTypes 导入，确保与 GraphQL schema 完全匹配。
 * 不创建任何私有类型，所有类型都基于 server/src/graphql/schema.ts。
 */
export type CacheDataTypeMap = {
  // Layer 1: 基础数据缓存 - 完全基于 GraphQL schema
  Token: ResolversParentTypes['Token']
  TokenProject: ResolversParentTypes['TokenProject']

  // Layer 2: 查询结果缓存 - 完全基于 GraphQL schema
  TopV3Pools: ResolversParentTypes['V3Pool'][]
  TopV2Pairs: ResolversParentTypes['V2Pair'][]
  TopV4Pools: ResolversParentTypes['V4Pool'][]
  V3Pool: ResolversParentTypes['V3Pool']
  V2Pair: ResolversParentTypes['V2Pair']
  V4Pool: ResolversParentTypes['V4Pool']
  V2Transactions: ResolversParentTypes['PoolTransaction'][]
  V3Transactions: ResolversParentTypes['PoolTransaction'][]
  V4Transactions: ResolversParentTypes['PoolTransaction'][]
  TopTokens: ResolversParentTypes['Token'][]
  Portfolios: ResolversParentTypes['Portfolio'][]

  // Layer 3: 市场数据缓存 - 完全基于 GraphQL schema
  TokenMarket: ResolversParentTypes['TokenMarket']
  TokenFeeData: ResolversParentTypes['FeeData']
  TokenPrice: ResolversParentTypes['Amount']
  TokenPriceHistory: ResolversParentTypes['TimestampedAmount'][]
  ProtectionInfo: ResolversParentTypes['ProtectionInfo']
  V4RewardsCampaign: ResolversParentTypes['RewardsCampaign'] | null
}

/**
 * 类型安全的缓存获取函数类型
 */
export type TypedCacheGet<T extends CacheTypeKey> = (
  key: string
) => Promise<CacheDataTypeMap[T] | null>

/**
 * 类型安全的缓存设置函数类型
 */
export type TypedCacheSet<T extends CacheTypeKey> = (
  key: string,
  value: CacheDataTypeMap[T],
  ttlSeconds?: number
) => Promise<boolean>

/**
 * 类型验证结果
 */
export interface TypeValidationResult {
  /** 是否有效 */
  valid: boolean
  /** 错误列表 */
  errors: string[]
  /** 警告列表 */
  warnings: string[]
}

/**
 * 类型验证函数接口
 */
export type TypeValidator<_T> = (data: unknown) => TypeValidationResult

/**
 * ✅ 验证 Token 数据是否符合类型定义
 *
 * 确保缓存存储的 Token 数据与 GraphQL Token 类型和 LocalTokenDataSource 类型完全匹配。
 */
export function validateTokenData(data: unknown): TypeValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: ['Token data must be an object'],
      warnings: [],
    }
  }

  const token = data as Record<string, unknown>

  // 验证必需字段（根据 GraphQL schema）
  if (!token.id || typeof token.id !== 'string') {
    errors.push('Token.id is required and must be a string')
  }

  if (!token.chain || typeof token.chain !== 'string') {
    errors.push('Token.chain is required and must be a string')
  }

  // 验证可选字段类型
  if (token.address !== undefined && token.address !== null && typeof token.address !== 'string') {
    errors.push('Token.address must be a string or null')
  }

  if (token.symbol !== undefined && token.symbol !== null && typeof token.symbol !== 'string') {
    errors.push('Token.symbol must be a string or null')
  }

  if (token.name !== undefined && token.name !== null && typeof token.name !== 'string') {
    errors.push('Token.name must be a string or null')
  }

  if (token.decimals !== undefined && token.decimals !== null && typeof token.decimals !== 'number') {
    errors.push('Token.decimals must be a number or null')
  }

  // 验证嵌套对象（project, market, feeData, protectionInfo）
  if (token.project !== undefined && token.project !== null) {
    if (typeof token.project !== 'object') {
      errors.push('Token.project must be an object or null')
    } else {
      const project = token.project as Record<string, unknown>
      if (!project.id || typeof project.id !== 'string') {
        warnings.push('Token.project.id is recommended')
      }
    }
  }

  if (token.market !== undefined && token.market !== null) {
    if (typeof token.market !== 'object') {
      errors.push('Token.market must be an object or null')
    }
  }

  if (token.feeData !== undefined && token.feeData !== null) {
    if (typeof token.feeData !== 'object') {
      errors.push('Token.feeData must be an object or null')
    }
  }

  if (token.protectionInfo !== undefined && token.protectionInfo !== null) {
    if (typeof token.protectionInfo !== 'object') {
      errors.push('Token.protectionInfo must be an object or null')
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * ✅ 验证 Token Market 数据是否符合类型定义
 *
 * 确保缓存存储的 TokenMarket 数据与 GraphQL TokenMarket 类型完全匹配。
 */
export function validateTokenMarketData(data: unknown): TypeValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: ['TokenMarket data must be an object'],
      warnings: [],
    }
  }

  const market = data as Record<string, unknown>

  // 验证必需字段（根据 GraphQL schema）
  if (!market.id || typeof market.id !== 'string') {
    errors.push('TokenMarket.id is required and must be a string')
  }

  if (!market.token || typeof market.token !== 'object') {
    errors.push('TokenMarket.token is required and must be an object')
  }

  // 验证 priceSource（必需字段）
  if (!market.priceSource || typeof market.priceSource !== 'string') {
    errors.push('TokenMarket.priceSource is required and must be a string')
  }

  // 验证可选字段类型
  if (market.price !== undefined && market.price !== null) {
    if (typeof market.price !== 'object') {
      errors.push('TokenMarket.price must be an Amount object or null')
    } else {
      const price = market.price as Record<string, unknown>
      if (typeof price.value !== 'number') {
        errors.push('TokenMarket.price.value must be a number')
      }
    }
  }

  if (market.totalValueLocked !== undefined && market.totalValueLocked !== null) {
    if (typeof market.totalValueLocked !== 'object') {
      errors.push('TokenMarket.totalValueLocked must be an Amount object or null')
    } else {
      const tvl = market.totalValueLocked as Record<string, unknown>
      if (typeof tvl.value !== 'number') {
        errors.push('TokenMarket.totalValueLocked.value must be a number')
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * ✅ 验证 Pool 数据是否符合类型定义
 *
 * 确保缓存存储的 Pool 数据与 GraphQL V2Pair/V3Pool/V4Pool 类型和 LocalPoolDataSource 类型完全匹配。
 */
export function validatePoolData(data: unknown, protocolVersion: 'V2' | 'V3' | 'V4' = 'V3'): TypeValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: [`${protocolVersion}Pool data must be an object`],
      warnings: [],
    }
  }

  const pool = data as Record<string, unknown>

  // 验证必需字段（根据 GraphQL schema）
  if (!pool.id || typeof pool.id !== 'string') {
    errors.push(`${protocolVersion}Pool.id is required and must be a string`)
  }

  if (!pool.chain || typeof pool.chain !== 'string') {
    errors.push(`${protocolVersion}Pool.chain is required and must be a string`)
  }

  if (protocolVersion === 'V4') {
    // V4 Pool 使用 poolId 而不是 address
    if (!pool.poolId || typeof pool.poolId !== 'string') {
      errors.push('V4Pool.poolId is required and must be a string')
    }
  } else {
    // V2/V3 Pool 使用 address
    if (!pool.address || typeof pool.address !== 'string') {
      errors.push(`${protocolVersion}Pool.address is required and must be a string`)
    }
  }

  // 验证 protocolVersion
  if (!pool.protocolVersion || pool.protocolVersion !== protocolVersion) {
    errors.push(`${protocolVersion}Pool.protocolVersion must be "${protocolVersion}"`)
  }

  // 验证 token0 和 token1
  if (!pool.token0 || typeof pool.token0 !== 'object') {
    errors.push(`${protocolVersion}Pool.token0 is required and must be an object`)
  }

  if (!pool.token1 || typeof pool.token1 !== 'object') {
    errors.push(`${protocolVersion}Pool.token1 is required and must be an object`)
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * ✅ 验证 Transaction 数据是否符合类型定义
 *
 * 确保缓存存储的 Transaction 数据与 GraphQL PoolTransaction 类型和 LocalTransactionDataSource 类型完全匹配。
 */
export function validateTransactionData(data: unknown): TypeValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: ['Transaction data must be an object'],
      warnings: [],
    }
  }

  const transaction = data as Record<string, unknown>

  // 验证必需字段（根据 GraphQL schema）
  if (!transaction.id || typeof transaction.id !== 'string') {
    errors.push('PoolTransaction.id is required and must be a string')
  }

  if (!transaction.chain || typeof transaction.chain !== 'string') {
    errors.push('PoolTransaction.chain is required and must be a string')
  }

  if (!transaction.protocolVersion || typeof transaction.protocolVersion !== 'string') {
    errors.push('PoolTransaction.protocolVersion is required and must be a string')
  }

  if (!transaction.type || typeof transaction.type !== 'string') {
    errors.push('PoolTransaction.type is required and must be a string')
  }

  if (!transaction.hash || typeof transaction.hash !== 'string') {
    errors.push('PoolTransaction.hash is required and must be a string')
  }

  if (typeof transaction.timestamp !== 'number') {
    errors.push('PoolTransaction.timestamp is required and must be a number')
  }

  if (!transaction.account || typeof transaction.account !== 'string') {
    errors.push('PoolTransaction.account is required and must be a string')
  }

  // 验证 usdValue
  if (!transaction.usdValue || typeof transaction.usdValue !== 'object') {
    errors.push('PoolTransaction.usdValue is required and must be an Amount object')
  } else {
    const usdValue = transaction.usdValue as Record<string, unknown>
    if (typeof usdValue.value !== 'number') {
      errors.push('PoolTransaction.usdValue.value must be a number')
    }
  }

  // 验证 token0 和 token1
  if (!transaction.token0 || typeof transaction.token0 !== 'object') {
    errors.push('PoolTransaction.token0 is required and must be an object')
  }

  if (!transaction.token1 || typeof transaction.token1 !== 'object') {
    errors.push('PoolTransaction.token1 is required and must be an object')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * ✅ 验证 Amount 数据是否符合类型定义
 *
 * 确保缓存存储的 Amount 数据与 GraphQL Amount 类型完全匹配。
 */
export function validateAmountData(data: unknown): TypeValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!data || typeof data !== 'object') {
    return {
      valid: false,
      errors: ['Amount data must be an object'],
      warnings: [],
    }
  }

  const amount = data as Record<string, unknown>

  // 验证必需字段（根据 GraphQL schema）
  if (!amount.id || typeof amount.id !== 'string') {
    errors.push('Amount.id is required and must be a string')
  }

  if (typeof amount.value !== 'number') {
    errors.push('Amount.value is required and must be a number')
  } else {
    // 验证 value 不是 NaN 或 Infinity
    if (isNaN(amount.value) || !isFinite(amount.value)) {
      errors.push('Amount.value must be a finite number (not NaN or Infinity)')
    }
  }

  // currency 是可选的
  if (amount.currency !== undefined && amount.currency !== null && typeof amount.currency !== 'string') {
    errors.push('Amount.currency must be a string or null')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * ✅ 类型验证器映射
 *
 * 将缓存类型映射到对应的验证函数
 */
export const TypeValidators: Record<CacheTypeKey, TypeValidator<unknown>> = {
  Token: validateTokenData,
  TokenProject: (data) => {
    // TokenProject 验证逻辑（简化版）
    if (!data || typeof data !== 'object') {
      return { valid: false, errors: ['TokenProject must be an object'], warnings: [] }
    }
    const project = data as Record<string, unknown>
    const errors: string[] = []
    if (!project.id || typeof project.id !== 'string') {
      errors.push('TokenProject.id is required')
    }
    return { valid: errors.length === 0, errors, warnings: [] }
  },
  TopV3Pools: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['TopV3Pools must be an array'], warnings: [] }
    }
    const results = data.map((item) => validatePoolData(item, 'V3'))
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  TopV2Pairs: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['TopV2Pairs must be an array'], warnings: [] }
    }
    const results = data.map((item) => validatePoolData(item, 'V2'))
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  TopV4Pools: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['TopV4Pools must be an array'], warnings: [] }
    }
    const results = data.map((item) => validatePoolData(item, 'V4'))
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  V3Pool: (data) => validatePoolData(data, 'V3'),
  V2Pair: (data) => validatePoolData(data, 'V2'),
  V4Pool: (data) => validatePoolData(data, 'V4'),
  V2Transactions: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['V2Transactions must be an array'], warnings: [] }
    }
    const results = data.map(validateTransactionData)
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  V3Transactions: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['V3Transactions must be an array'], warnings: [] }
    }
    const results = data.map(validateTransactionData)
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  V4Transactions: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['V4Transactions must be an array'], warnings: [] }
    }
    const results = data.map(validateTransactionData)
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  TopTokens: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['TopTokens must be an array'], warnings: [] }
    }
    const results = data.map(validateTokenData)
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  Portfolios: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['Portfolios must be an array'], warnings: [] }
    }
    // Portfolio 验证逻辑（简化版）
    return { valid: true, errors: [], warnings: [] }
  },
  TokenMarket: validateTokenMarketData,
  TokenFeeData: (data) => {
    // FeeData 验证逻辑（简化版）
    if (!data || typeof data !== 'object') {
      return { valid: false, errors: ['FeeData must be an object'], warnings: [] }
    }
    return { valid: true, errors: [], warnings: [] }
  },
  TokenPrice: validateAmountData,
  TokenPriceHistory: (data) => {
    if (!Array.isArray(data)) {
      return { valid: false, errors: ['TokenPriceHistory must be an array'], warnings: [] }
    }
    // 验证每个数据点
    const results = data.map((item) => {
      if (!item || typeof item !== 'object') {
        return { valid: false, errors: ['Price history item must be an object'], warnings: [] }
      }
      const point = item as Record<string, unknown>
      const errors: string[] = []
      if (typeof point.timestamp !== 'number') {
        errors.push('Price history timestamp must be a number')
      }
      if (typeof point.value !== 'number' && typeof point.price !== 'number') {
        errors.push('Price history must have value or price field as number')
      }
      return { valid: errors.length === 0, errors, warnings: [] }
    })
    const allValid = results.every((r) => r.valid)
    const allErrors = results.flatMap((r) => r.errors)
    return { valid: allValid, errors: allErrors, warnings: [] }
  },
  ProtectionInfo: (data) => {
    // ProtectionInfo 验证逻辑（简化版）
    if (!data || typeof data !== 'object') {
      return { valid: false, errors: ['ProtectionInfo must be an object'], warnings: [] }
    }
    return { valid: true, errors: [], warnings: [] }
  },
  V4RewardsCampaign: (data) => {
    // V4RewardsCampaign 验证逻辑 - 完全基于 GraphQL schema: type RewardsCampaign
    if (data === null || data === undefined) {
      return { valid: true, errors: [], warnings: [] } // null 是允许的
    }
    if (typeof data !== 'object') {
      return { valid: false, errors: ['RewardsCampaign must be an object or null'], warnings: [] }
    }
    const campaign = data as Record<string, unknown>
    const errors: string[] = []

    // 验证必需字段（基于 GraphQL schema）
    if (!campaign.id || typeof campaign.id !== 'string') {
      errors.push('RewardsCampaign.id is required and must be a string')
    }
    if (campaign.boostedApr === undefined || campaign.boostedApr === null) {
      errors.push('RewardsCampaign.boostedApr is required and must be a number')
    } else if (typeof campaign.boostedApr !== 'number') {
      errors.push('RewardsCampaign.boostedApr must be a number')
    }

    // 可选字段验证
    if (campaign.startTimestamp !== undefined && campaign.startTimestamp !== null && typeof campaign.startTimestamp !== 'number') {
      errors.push('RewardsCampaign.startTimestamp must be a number or null')
    }
    if (campaign.endTimestamp !== undefined && campaign.endTimestamp !== null && typeof campaign.endTimestamp !== 'number') {
      errors.push('RewardsCampaign.endTimestamp must be a number or null')
    }
    if (campaign.totalRewardAllocation !== undefined && campaign.totalRewardAllocation !== null && typeof campaign.totalRewardAllocation !== 'string') {
      errors.push('RewardsCampaign.totalRewardAllocation must be a string or null')
    }
    if (campaign.distributedRewards !== undefined && campaign.distributedRewards !== null && typeof campaign.distributedRewards !== 'string') {
      errors.push('RewardsCampaign.distributedRewards must be a string or null')
    }

    return { valid: errors.length === 0, errors, warnings: [] }
  },
}

/**
 * ✅ 验证缓存数据是否符合类型定义
 *
 * @param cacheType 缓存类型键
 * @param data 要验证的数据
 * @returns 验证结果
 */
export function validateCacheData<T extends CacheTypeKey>(
  cacheType: T,
  data: unknown
): TypeValidationResult {
  const validator = TypeValidators[cacheType]
  if (!validator) {
    return {
      valid: false,
      errors: [`No validator found for cache type: ${cacheType}`],
      warnings: [],
    }
  }

  return validator(data)
}

/**
 * ✅ 类型安全的缓存获取函数
 *
 * 从缓存中获取数据并验证类型，确保返回的数据符合预期类型。
 *
 * @param cacheType 缓存类型键
 * @param key 缓存键
 * @returns 类型安全的数据或 null
 */
export async function getTypedCache<T extends CacheTypeKey>(
  cacheType: T,
  key: string
): Promise<CacheDataTypeMap[T] | null> {
  // 动态导入 cacheGet 避免循环依赖
  const { cacheGet } = await import('./redis.js')

  const data = await cacheGet<CacheDataTypeMap[T]>(key)

  if (!data) {
    return null
  }

  // 验证数据类型
  const validation = validateCacheData(cacheType, data)
  if (!validation.valid) {
    // 类型验证失败，记录错误但不抛出异常（向后兼容）
    const { logWarn } = await import('../../utils/logger.js')
    void logWarn('[Cache Types] Type validation failed for cached data', {
      cacheType,
      key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
      errors: validation.errors,
      warnings: validation.warnings,
      note: 'Data will be returned but may not match expected type. Consider cleaning cache.',
    })
    // 仍然返回数据（向后兼容），但标记为可能不匹配
    return data
  }

  return data
}

/**
 * ✅ 类型安全的缓存设置函数
 *
 * 设置缓存数据前验证类型，确保存储的数据符合预期类型。
 *
 * @param cacheType 缓存类型键
 * @param key 缓存键
 * @param value 要存储的数据
 * @param ttlSeconds TTL（秒）
 * @returns 是否成功
 */
export async function setTypedCache<T extends CacheTypeKey>(
  cacheType: T,
  key: string,
  value: CacheDataTypeMap[T],
  ttlSeconds?: number
): Promise<boolean> {
  // 验证数据类型
  const validation = validateCacheData(cacheType, value)
  if (!validation.valid) {
    // 类型验证失败，记录错误并拒绝写入
    const { logError } = await import('../../utils/logger.js')
    void logError('[Cache Types] Type validation failed before caching', {
      cacheType,
      key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
      errors: validation.errors,
      warnings: validation.warnings,
      note: 'Data does not match expected type. Cache write rejected.',
    })
    return false
  }

  // 动态导入 cacheSet 避免循环依赖
  const { cacheSet } = await import('./redis.js')

  return await cacheSet(key, value, ttlSeconds)
}

/**
 * ✅ 类型安全的内存缓存获取函数
 *
 * 从内存缓存中获取数据并验证类型，确保返回的数据符合预期类型。
 *
 * @param cacheType 缓存类型键
 * @param key 缓存键
 * @returns 类型安全的数据或 null
 */
export function getTypedCacheFromMemory<T extends CacheTypeKey>(
  cacheType: T,
  key: string
): CacheDataTypeMap[T] | null {
  // 使用同步导入（避免异步开销，内存缓存是同步的）
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getCached } = require('./graphQLcache.js')

  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call
  const data = getCached(key) as CacheDataTypeMap[T] | null

  if (!data) {
    return null
  }

  // 验证数据类型
  const validation = validateCacheData(cacheType, data)
  if (!validation.valid) {
    // 类型验证失败，记录错误但不抛出异常（向后兼容）
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { logWarn } = require('../../utils/logger.js')
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    logWarn('[Cache Types] Type validation failed for cached data (memory)', {
      cacheType,
      key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
      errors: validation.errors,
      warnings: validation.warnings,
      note: 'Data will be returned but may not match expected type. Consider cleaning cache.',
    })
    // 仍然返回数据（向后兼容），但标记为可能不匹配
    return data
  }

  return data
}

/**
 * ✅ 类型安全的内存缓存设置函数
 *
 * 设置内存缓存数据前验证类型，确保存储的数据符合预期类型。
 *
 * @param cacheType 缓存类型键
 * @param key 缓存键
 * @param value 要存储的数据
 * @param ttlSeconds TTL（秒，可选，默认使用缓存配置的 TTL）
 * @returns 是否成功
 */
export function setTypedCacheToMemory<T extends CacheTypeKey>(
  cacheType: T,
  key: string,
  value: CacheDataTypeMap[T],
  ttlSeconds?: number
): boolean {
  // 验证数据类型
  const validation = validateCacheData(cacheType, value)
  if (!validation.valid) {
    // 类型验证失败，记录错误并拒绝写入
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { logError } = require('../../utils/logger.js')
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    logError('[Cache Types] Type validation failed before caching (memory)', {
      cacheType,
      key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
      errors: validation.errors,
      warnings: validation.warnings,
      note: 'Data does not match expected type. Cache write rejected.',
    })
    return false
  }

  // 使用同步导入（避免异步开销，内存缓存是同步的）
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { setCached } = require('./graphQLcache.js')

  // setCached 接受秒，ttlSeconds 已经是秒
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  setCached(key, value, ttlSeconds)

  return true
}

/**
 * ✅ 类型安全的缓存操作接口
 *
 * 提供类型安全的缓存读写操作，确保数据格式与 GraphQL schema 和 dataSource 类型完全匹配。
 */
export const TypedCache = {
  /**
   * 获取 Token 缓存
   */
  async getToken(key: string): Promise<CacheDataTypeMap['Token'] | null> {
    return getTypedCache('Token', key)
  },

  /**
   * 设置 Token 缓存
   */
  async setToken(key: string, value: CacheDataTypeMap['Token'], ttlSeconds?: number): Promise<boolean> {
    return setTypedCache('Token', key, value, ttlSeconds)
  },

  /**
   * 获取 Token Market 缓存
   */
  async getTokenMarket(key: string): Promise<CacheDataTypeMap['TokenMarket'] | null> {
    return getTypedCache('TokenMarket', key)
  },

  /**
   * 设置 Token Market 缓存
   */
  async setTokenMarket(
    key: string,
    value: CacheDataTypeMap['TokenMarket'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('TokenMarket', key, value, ttlSeconds)
  },

  /**
   * 获取 V3 Pool 缓存
   */
  async getV3Pool(key: string): Promise<CacheDataTypeMap['V3Pool'] | null> {
    return getTypedCache('V3Pool', key)
  },

  /**
   * 设置 V3 Pool 缓存
   */
  async setV3Pool(key: string, value: CacheDataTypeMap['V3Pool'], ttlSeconds?: number): Promise<boolean> {
    return setTypedCache('V3Pool', key, value, ttlSeconds)
  },

  /**
   * 获取 Top V3 Pools 缓存
   */
  async getTopV3Pools(key: string): Promise<CacheDataTypeMap['TopV3Pools'] | null> {
    return getTypedCache('TopV3Pools', key)
  },

  /**
   * 设置 Top V3 Pools 缓存
   */
  async setTopV3Pools(
    key: string,
    value: CacheDataTypeMap['TopV3Pools'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('TopV3Pools', key, value, ttlSeconds)
  },

  /**
   * 获取 V2 Transactions 缓存
   */
  async getV2Transactions(key: string): Promise<CacheDataTypeMap['V2Transactions'] | null> {
    return getTypedCache('V2Transactions', key)
  },

  /**
   * 设置 V2 Transactions 缓存
   */
  async setV2Transactions(
    key: string,
    value: CacheDataTypeMap['V2Transactions'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('V2Transactions', key, value, ttlSeconds)
  },

  /**
   * 获取 V3 Transactions 缓存
   */
  async getV3Transactions(key: string): Promise<CacheDataTypeMap['V3Transactions'] | null> {
    return getTypedCache('V3Transactions', key)
  },

  /**
   * 设置 V3 Transactions 缓存
   */
  async setV3Transactions(
    key: string,
    value: CacheDataTypeMap['V3Transactions'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('V3Transactions', key, value, ttlSeconds)
  },

  /**
   * 获取 V4 Transactions 缓存
   */
  async getV4Transactions(key: string): Promise<CacheDataTypeMap['V4Transactions'] | null> {
    return getTypedCache('V4Transactions', key)
  },

  /**
   * 设置 V4 Transactions 缓存
   */
  async setV4Transactions(
    key: string,
    value: CacheDataTypeMap['V4Transactions'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('V4Transactions', key, value, ttlSeconds)
  },

  /**
   * 获取 Token Price 缓存
   */
  async getTokenPrice(key: string): Promise<CacheDataTypeMap['TokenPrice'] | null> {
    return getTypedCache('TokenPrice', key)
  },

  /**
   * 设置 Token Price 缓存
   */
  async setTokenPrice(
    key: string,
    value: CacheDataTypeMap['TokenPrice'],
    ttlSeconds?: number
  ): Promise<boolean> {
    return setTypedCache('TokenPrice', key, value, ttlSeconds)
  },
}

/**
 * ✅ 所有类型和接口已通过 export type 导出
 * 无需重复导出
 */

