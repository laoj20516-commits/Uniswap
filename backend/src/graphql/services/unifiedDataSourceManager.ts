/**
 * Unified Data Source Manager
 *
 * 统一数据源管理器
 *
 * 提供 UnifiedDataSourceStructure 的完整管理功能，包括：
 * - 数据加载和初始化
 * - 字段访问接口（tokens, pools, portfolios, historical 等）
 * - 缓存管理
 * - 错误处理和日志记录
 *
 * @module unifiedDataSourceManager
 * @see {@link ../types/dataSource.types.ts} For type definitions
 * @see {@link ./localDataService.ts} For file reading utilities
 */

import logger from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { getChainId } from '../client.js'
import type { Chain } from '../../types/chain.js'
import type {
  UnifiedDataSourceStructure,
  UnifiedDataSourceMetadata,
  LocalTokenDataSource,
  LocalPoolDataSource,
  LocalPortfolioDataSource,
  NFTAssetDataSourceStructure,
  LocalTransactionDataSource,
  FeeData,
  RewardsCampaignData,
  ActivityDataSource,
  TokenListDataSource,
  HistoricalTVLDataPointStructure,
  HistoricalPriceDataPointStructure,
  HistoricalVolumeDataPointStructure,
  HistoricalProtocolStatsDataPointStructure,
} from '../../types/dataSource.types.js'
import { getUnifiedDataSource } from './localDataService.js'

/**
 * UnifiedDataSourceManager 类
 *
 * 单例模式，管理 UnifiedDataSourceStructure 的加载、缓存和访问
 *
 * @class UnifiedDataSourceManager
 * @example
 * ```typescript
 * // 获取单例实例
 * const manager = UnifiedDataSourceManager.getInstance()
 *
 * // 初始化（在服务器启动时调用）
 * await manager.initialize()
 *
 * // 访问数据
 * const tokens = manager.getTokens()
 * const pools = manager.getPools()
 * const historicalVolume = manager.getHistoricalVolume('8453', '0x...')
 * ```
 */
export class UnifiedDataSourceManager {
  /**
   * 单例实例
   * @private
   * @static
   * @type {UnifiedDataSourceManager | null}
   */
  private static instance: UnifiedDataSourceManager | null = null

  /**
   * 统一数据源结构
   * @private
   * @type {UnifiedDataSourceStructure | null}
   */
  private dataSource: UnifiedDataSourceStructure | null = null

  /**
   * 是否已初始化
   * @private
   * @type {boolean}
   */
  private initialized: boolean = false

  /**
   * 初始化时间戳
   * @private
   * @type {number | null}
   */
  private initTimestamp: number | null = null

  /**
   * 私有构造函数（单例模式）
   * @private
   */
  private constructor() {
    // 单例模式，不允许外部直接实例化
  }

  /**
   * 获取单例实例
   *
   * @static
   * @returns {UnifiedDataSourceManager} 单例实例
   * @example
   * ```typescript
   * const manager = UnifiedDataSourceManager.getInstance()
   * ```
   */
  public static getInstance(): UnifiedDataSourceManager {
    if (!UnifiedDataSourceManager.instance) {
      UnifiedDataSourceManager.instance = new UnifiedDataSourceManager()
    }
    return UnifiedDataSourceManager.instance
  }

  /**
   * 初始化数据源
   *
   * 从 localDataService 加载 UnifiedDataSourceStructure
   * 如果加载失败，会创建一个空的数据结构作为后备
   *
   * @async
   * @returns {Promise<boolean>} 初始化是否成功
   * @throws {Error} 如果初始化过程中发生严重错误
   * @example
   * ```typescript
   * const manager = UnifiedDataSourceManager.getInstance()
   * const success = await manager.initialize()
   * if (success) {
   *   console.log('Data source initialized successfully')
   * }
   * ```
   */
  public async initialize(): Promise<boolean> {
    try {
      const dataSource = getUnifiedDataSource()

      if (dataSource) {
        this.dataSource = dataSource
        this.initialized = true
        this.initTimestamp = getCurrentTimestamp()

        const metadata = dataSource.metadata
        logger.info('UnifiedDataSourceManager: Initialized successfully', {
          version: `${metadata.version.major}.${metadata.version.minor}.${metadata.version.patch}`,
          generatedAt: metadata.generatedAt,
          tokensCount: dataSource.tokens?.length || 0,
          poolsCount: dataSource.pools?.length || 0,
          portfoliosCount: dataSource.portfolios?.length || 0,
          hasHistoricalData: !!dataSource.historical,
          hasVolumeData: !!dataSource.historical?.volume,
        })

        return true
      } else {
        // 创建空的数据结构作为后备
        this.dataSource = this.createEmptyDataSource()
        this.initialized = true
        this.initTimestamp = getCurrentTimestamp()

        logger.warn('UnifiedDataSourceManager: Initialized with empty data source (fallback)')
        return false
      }
    } catch (error) {
      logger.error('UnifiedDataSourceManager: Initialization failed', {
        error: error instanceof Error ? error.message : String(error),
      })

      // 即使失败也创建空的数据结构，避免后续访问错误
      this.dataSource = this.createEmptyDataSource()
      this.initialized = true
      this.initTimestamp = getCurrentTimestamp()

      return false
    }
  }

  /**
   * 创建空的数据源结构（后备方案）
   *
   * @private
   * @returns {UnifiedDataSourceStructure} 空的数据源结构
   */
  private createEmptyDataSource(): UnifiedDataSourceStructure {
    return {
      metadata: {
        version: {
          major: 1,
          minor: 0,
          patch: 0,
        },
        generatedAt: new Date().toISOString(),
        description: 'Empty data source (fallback)',
      },
      tokens: [],
      pools: [],
      portfolios: [],
    }
  }

  /**
   * 检查是否已初始化
   *
   * @returns {boolean} 是否已初始化
   */
  public isInitialized(): boolean {
    return this.initialized && this.dataSource !== null
  }

  /**
   * 获取元数据
   *
   * @returns {UnifiedDataSourceMetadata | null} 元数据，如果未初始化则返回 null
   */
  public getMetadata(): UnifiedDataSourceMetadata | null {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getMetadata called before initialization')
      return null
    }
    return this.dataSource?.metadata || null
  }

  /**
   * 获取所有 Token 数据
   *
   * @returns {LocalTokenDataSource[]} Token 数据数组
   * @example
   * ```typescript
   * const tokens = manager.getTokens()
   * const ethereumTokens = tokens.filter(t => t.chain === 'ETHEREUM')
   * ```
   */
  public getTokens(): LocalTokenDataSource[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getTokens called before initialization')
      return []
    }
    return this.dataSource?.tokens || []
  }

  /**
   * 根据链和地址查找 Token
   *
   * @param {Chain} chain - 链名称
   * @param {string} address - Token 地址（可选，原生 Token 可以为空）
   * @returns {LocalTokenDataSource | null} 找到的 Token，如果不存在则返回 null
   * @example
   * ```typescript
   * const token = manager.findToken('ETHEREUM', '0x...')
   * if (token) {
   *   console.log(token.symbol, token.name)
   * }
   * ```
   */
  public findToken(chain: Chain, address?: string): LocalTokenDataSource | null {
    const tokens = this.getTokens()
    if (tokens.length === 0) {
      return null
    }

    const chainId = getChainId(chain)
    const lowerAddress = address?.toLowerCase()

    return (
      tokens.find((token) => {
        const tokenChainId = token.chainId || (token.chain ? getChainId(token.chain) : null)
        if (tokenChainId !== chainId) {
          return false
        }

        // 如果没有提供地址，查找原生 Token
        if (!lowerAddress) {
          return !token.address || token.standard === 'NATIVE'
        }

        // 匹配地址
        const tokenAddress = token.address?.toLowerCase()
        return tokenAddress === lowerAddress
      }) || null
    )
  }

  /**
   * 获取所有 Pool 数据
   *
   * @returns {LocalPoolDataSource[]} Pool 数据数组
   * @example
   * ```typescript
   * const pools = manager.getPools()
   * const v3Pools = pools.filter(p => p.protocolVersion === 'V3')
   * ```
   */
  public getPools(): LocalPoolDataSource[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getPools called before initialization')
      return []
    }
    return this.dataSource?.pools || []
  }

  /**
   * 根据链和协议版本获取 Pool 数据
   *
   * @param {Chain} chain - 链名称（可选）
   * @param {'V2' | 'V3' | 'V4'} protocolVersion - 协议版本（可选）
   * @returns {LocalPoolDataSource[]} 过滤后的 Pool 数据数组
   * @example
   * ```typescript
   * const v3Pools = manager.getPoolsByChainAndVersion('ETHEREUM', 'V3')
   * ```
   */
  public getPoolsByChainAndVersion(chain?: Chain, protocolVersion?: 'V2' | 'V3' | 'V4'): LocalPoolDataSource[] {
    const pools = this.getPools()
    if (pools.length === 0) {
      return []
    }

    return pools.filter((pool) => {
      if (chain) {
        const poolChainId = pool.chainId || (pool.chain ? getChainId(pool.chain) : null)
        const targetChainId = getChainId(chain)
        if (poolChainId !== targetChainId) {
          return false
        }
      }

      if (protocolVersion && pool.protocolVersion !== protocolVersion) {
        return false
      }

      return true
    })
  }

  /**
   * 获取所有 Portfolio 数据
   *
   * @returns {LocalPortfolioDataSource[]} Portfolio 数据数组
   */
  public getPortfolios(): LocalPortfolioDataSource[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getPortfolios called before initialization')
      return []
    }
    return this.dataSource?.portfolios || []
  }

  /**
   * 根据所有者地址查找 Portfolio
   *
   * @param {string} ownerAddress - 所有者地址
   * @returns {LocalPortfolioDataSource | null} 找到的 Portfolio，如果不存在则返回 null
   */
  public findPortfolio(ownerAddress: string): LocalPortfolioDataSource | null {
    const portfolios = this.getPortfolios()
    if (portfolios.length === 0) {
      return null
    }

    const lowerAddress = ownerAddress.toLowerCase()
    return (
      portfolios.find((portfolio) => portfolio.ownerAddress?.toLowerCase() === lowerAddress) || null
    )
  }

  /**
   * 获取所有 NFT 数据
   *
   * @returns {NFTAssetDataSourceStructure[]} NFT 数据数组
   */
  public getNFTs(): NFTAssetDataSourceStructure[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getNFTs called before initialization')
      return []
    }
    return this.dataSource?.nfts || []
  }

  /**
   * 获取所有交易数据
   *
   * @returns {LocalTransactionDataSource[]} 交易数据数组
   */
  public getTransactions(): LocalTransactionDataSource[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getTransactions called before initialization')
      return []
    }
    return this.dataSource?.transactions || []
  }

  /**
   * 获取所有费用数据
   *
   * @returns {FeeData[]} 费用数据数组
   */
  public getFeeData(): FeeData[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getFeeData called before initialization')
      return []
    }
    return this.dataSource?.feeData || []
  }

  /**
   * 获取所有奖励数据
   *
   * @returns {Record<string, Record<string, RewardsCampaignData>>} 奖励数据（嵌套对象：ownerAddress -> tokenAddress -> RewardsCampaignData）
   */
  public getRewards(): Record<string, Record<string, RewardsCampaignData>> {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getRewards called before initialization')
      return {}
    }
    return this.dataSource?.rewards || {}
  }

  /**
   * 获取所有活动数据
   *
   * @returns {ActivityDataSource[]} 活动数据数组
   */
  public getActivities(): ActivityDataSource[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getActivities called before initialization')
      return []
    }
    return this.dataSource?.activities || []
  }

  /**
   * 获取 Token 列表数据源
   *
   * @returns {TokenListDataSource | null} Token 列表数据源，如果不存在则返回 null
   */
  public getTokenList(): TokenListDataSource | null {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getTokenList called before initialization')
      return null
    }
    return this.dataSource?.tokenlist || null
  }

  /**
   * 获取历史 TVL 数据
   *
   * @param {string} chainId - 链 ID（字符串格式，如 "8453"）
   * @param {string} tokenAddress - Token 地址
   * @returns {HistoricalTVLDataPointStructure[]} 历史 TVL 数据点数组
   * @example
   * ```typescript
   * const tvlData = manager.getHistoricalTVL('8453', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')
   * ```
   */
  public getHistoricalTVL(chainId: string, tokenAddress: string): HistoricalTVLDataPointStructure[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getHistoricalTVL called before initialization')
      return []
    }

    const historical = this.dataSource?.historical
    if (!historical?.tvl) {
      return []
    }

    const chainData = historical.tvl[chainId]
    if (!chainData) {
      return []
    }

    const lowerAddress = tokenAddress.toLowerCase()
    return chainData[lowerAddress] || []
  }

  /**
   * 获取历史价格数据
   *
   * @param {string} chainId - 链 ID（字符串格式，如 "8453"）
   * @param {string} tokenAddress - Token 地址
   * @returns {HistoricalPriceDataPointStructure[]} 历史价格数据点数组
   * @example
   * ```typescript
   * const priceData = manager.getHistoricalPrice('8453', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')
   * ```
   */
  public getHistoricalPrice(chainId: string, tokenAddress: string): HistoricalPriceDataPointStructure[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getHistoricalPrice called before initialization')
      return []
    }

    const historical = this.dataSource?.historical
    if (!historical?.price) {
      return []
    }

    const chainData = historical.price[chainId]
    if (!chainData) {
      return []
    }

    const lowerAddress = tokenAddress.toLowerCase()
    return chainData[lowerAddress] || []
  }

  /**
   * 获取历史交易量数据
   *
   * @param {string} chainId - 链 ID（字符串格式，如 "8453"）
   * @param {string} tokenAddress - Token 地址
   * @returns {HistoricalVolumeDataPointStructure[]} 历史交易量数据点数组
   * @example
   * ```typescript
   * const volumeData = manager.getHistoricalVolume('8453', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')
   * ```
   */
  public getHistoricalVolume(chainId: string, tokenAddress: string): HistoricalVolumeDataPointStructure[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getHistoricalVolume called before initialization')
      return []
    }

    const historical = this.dataSource?.historical
    if (!historical?.volume) {
      return []
    }

    const chainData = historical.volume[chainId]
    if (!chainData) {
      return []
    }

    const lowerAddress = tokenAddress.toLowerCase()
    return chainData[lowerAddress] || []
  }

  /**
   * 获取历史协议统计数据
   *
   * @param {string} chainId - 链 ID（字符串格式，如 "8453"）
   * @returns {HistoricalProtocolStatsDataPointStructure[]} 历史协议统计数据点数组
   * @example
   * ```typescript
   * const protocolStats = manager.getHistoricalProtocolStats('8453')
   * ```
   */
  public getHistoricalProtocolStats(chainId: string): HistoricalProtocolStatsDataPointStructure[] {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getHistoricalProtocolStats called before initialization')
      return []
    }

    const historical = this.dataSource?.historical
    if (!historical?.protocolStats) {
      return []
    }

    return historical.protocolStats[chainId] || []
  }

  /**
   * 获取完整的数据源结构
   *
   * @returns {UnifiedDataSourceStructure | null} 完整的数据源结构，如果未初始化则返回 null
   * @example
   * ```typescript
   * const dataSource = manager.getDataSource()
   * if (dataSource) {
   *   console.log('Total tokens:', dataSource.tokens.length)
   * }
   * ```
   */
  public getDataSource(): UnifiedDataSourceStructure | null {
    if (!this.isInitialized()) {
      logger.warn('UnifiedDataSourceManager: getDataSource called before initialization')
      return null
    }
    return this.dataSource
  }

  /**
   * 重新加载数据源
   *
   * 强制从文件重新加载数据，清除缓存
   *
   * @async
   * @returns {Promise<boolean>} 重新加载是否成功
   * @example
   * ```typescript
   * // 在数据更新后重新加载
   * await manager.reload()
   * ```
   */
  public async reload(): Promise<boolean> {
    logger.info('UnifiedDataSourceManager: Reloading data source...')
    this.dataSource = null
    this.initialized = false
    this.initTimestamp = null
    return await this.initialize()
  }

  /**
   * 获取初始化时间戳
   *
   * @returns {number | null} 初始化时间戳（毫秒），如果未初始化则返回 null
   */
  public getInitTimestamp(): number | null {
    return this.initTimestamp
  }

  /**
   * 获取数据源统计信息
   *
   * @returns {object} 统计信息对象
   * @example
   * ```typescript
   * const stats = manager.getStats()
   * console.log('Tokens:', stats.tokensCount)
   * console.log('Pools:', stats.poolsCount)
   * ```
   */
  public getStats(): {
    initialized: boolean
    initTimestamp: number | null
    tokensCount: number
    poolsCount: number
    portfoliosCount: number
    nftsCount: number
    transactionsCount: number
    feeDataCount: number
    activitiesCount: number
    hasHistoricalData: boolean
    hasHistoricalTVL: boolean
    hasHistoricalPrice: boolean
    hasHistoricalVolume: boolean
    hasHistoricalProtocolStats: boolean
    version: string | null
  } {
    const dataSource = this.dataSource

    return {
      initialized: this.initialized,
      initTimestamp: this.initTimestamp,
      tokensCount: dataSource?.tokens?.length || 0,
      poolsCount: dataSource?.pools?.length || 0,
      portfoliosCount: dataSource?.portfolios?.length || 0,
      nftsCount: dataSource?.nfts?.length || 0,
      transactionsCount: dataSource?.transactions?.length || 0,
      feeDataCount: dataSource?.feeData?.length || 0,
      activitiesCount: dataSource?.activities?.length || 0,
      hasHistoricalData: !!dataSource?.historical,
      hasHistoricalTVL: !!dataSource?.historical?.tvl,
      hasHistoricalPrice: !!dataSource?.historical?.price,
      hasHistoricalVolume: !!dataSource?.historical?.volume,
      hasHistoricalProtocolStats: !!dataSource?.historical?.protocolStats,
      version: dataSource?.metadata
        ? `${dataSource.metadata.version.major}.${dataSource.metadata.version.minor}.${dataSource.metadata.version.patch}`
        : null,
    }
  }
}

/**
 * 导出单例实例的便捷访问函数
 *
 * @returns {UnifiedDataSourceManager} 单例实例
 * @example
 * ```typescript
 * import { getUnifiedDataSourceManager } from './unifiedDataSourceManager'
 * const manager = getUnifiedDataSourceManager()
 * ```
 */
export function getUnifiedDataSourceManager(): UnifiedDataSourceManager {
  return UnifiedDataSourceManager.getInstance()
}

