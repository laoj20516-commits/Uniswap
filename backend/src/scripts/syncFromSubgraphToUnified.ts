/**
 * 从子图同步数据到 unifiedDataSource.json（优化版）
 *
 * 功能：
 * 1. 从子图查询 Token 数据（包括市场数据）
 * 2. 从子图查询 Pool 数据（V2/V3/V4）
 * 3. 转换为 LocalTokenDataSource 和 LocalPoolDataSource 格式
 * 4. 保存到 unifiedDataSource.json
 *
 * 优化特性：
 * - ✅ 并发控制：限制同时获取市场数据的数量
 * - ✅ 进度条显示：实时显示同步进度
 * - ✅ 断点续传：支持从上次中断处继续
 * - ✅ 中间结果保存：定期保存进度，避免重复查询
 * - ✅ 错误恢复：记录失败项，支持重试
 *
 * 使用方法：
 *   ts-node server/src/scripts/syncFromSubgraphToUnified.ts
 *   ts-node server/src/scripts/syncFromSubgraphToUnified.ts --chain ETHEREUM --token-limit 1000 --concurrency 10
 *   ts-node server/src/scripts/syncFromSubgraphToUnified.ts --resume  # 从上次中断处继续
 */

import { gql } from 'graphql-tag'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { createChainApolloClient } from '../graphql/client.js'
import { getTokenMarketData } from '../graphql/services/tokenMarketService.js'
import { getTokenProjectData } from '../graphql/services/tokenProjectService.js'
import type { LocalTokenDataSource, LocalPoolDataSource } from '../types/dataSource.types.js'
import logger from '../utils/logger.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename } from '../types/graphql.js'
import { getChainId } from '../graphql/client.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 路径配置
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const OUTPUT_FILE = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
const CHECKPOINT_DIR = path.join(WEB_DATA_DIR, '.sync-checkpoints')
const CHECKPOINT_FILE = path.join(CHECKPOINT_DIR, 'checkpoint.json')
const FAILED_ITEMS_FILE = path.join(CHECKPOINT_DIR, 'failed-items.json')

// 默认配置
const DEFAULT_CHAIN: Chain = Chain.Ethereum
const DEFAULT_TOKEN_LIMIT = 1000
const DEFAULT_POOL_LIMIT = 500
const BATCH_SIZE = 100 // 每批处理的 Token 数量
const DEFAULT_CONCURRENCY = 10 // 默认并发数（同时获取市场数据的数量）
const CHECKPOINT_INTERVAL = 50 // 每处理 N 个 Token 保存一次检查点
const MAX_RETRIES = 3 // 最大重试次数
const RETRY_DELAY = 2000 // 重试延迟（毫秒）

// 尝试导入 cli-progress（可选）
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress 未安装，将使用简单日志
}

/**
 * 简单的并发控制实现（不依赖外部库）
 */
class ConcurrencyLimiter {
  private running = 0
  private queue: Array<() => Promise<void>> = []

  constructor(private limit: number) {}

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        this.running++
        try {
          const result = await fn()
          resolve(result)
        } catch (error) {
          reject(error)
        } finally {
          this.running--
          this.processQueue()
        }
      })
      this.processQueue()
    })
  }

  private processQueue() {
    while (this.running < this.limit && this.queue.length > 0) {
      const task = this.queue.shift()
      if (task) {
        task()
      }
    }
  }

  async waitForAll(): Promise<void> {
    while (this.running > 0 || this.queue.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
}

/**
 * 检查点数据结构
 */
interface Checkpoint {
  chain: Chain
  tokenLimit: number
  poolLimit: number
  tokensProcessed: number
  poolsProcessed: number
  tokenSkip: number
  poolSkip: number
  processedTokenIds: string[]
  processedPoolIds: string[]
  startTime: string
  lastUpdateTime: string
}

/**
 * 失败项数据结构
 */
interface FailedItem {
  type: 'token' | 'pool'
  id: string
  address?: string
  error: string
  timestamp: string
  retryCount: number
}

/**
 * 查询所有 Token 的 GraphQL 查询
 */
const GET_ALL_TOKENS_QUERY = gql`
  query GetAllTokens($first: Int!, $skip: Int!) {
    tokens(
      first: $first
      skip: $skip
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      volumeUSD
      priceUSD
      feesUSD
      totalSupply
      derivedETH
    }
  }
`

/**
 * 查询所有 V3 Pool 的 GraphQL 查询
 */
const GET_ALL_V3_POOLS_QUERY = gql`
  query GetAllV3Pools($first: Int!, $skip: Int!) {
    pools(
      first: $first
      skip: $skip
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      createdAtTimestamp
      feeTier
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      txCount
      totalValueLockedToken0
      totalValueLockedToken1
      totalValueLockedUSD
      volumeUSD
      feesUSD
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
    }
  }
`

/**
 * 将字符串转换为 Chain 枚举（GraphQL schema 为唯一来源）
 */
function parseChain(chainString: string): Chain | null {
  const chainMap: Record<string, Chain> = {
    ETHEREUM: Chain.Ethereum,
    POLYGON: Chain.Polygon,
    ARBITRUM: Chain.Arbitrum,
    OPTIMISM: Chain.Optimism,
    BASE: Chain.Base,
    AVALANCHE: Chain.Avalanche,
    CELO: Chain.Celo,
    BNB: Chain.Bnb,
    BLAST: Chain.Blast,
    ZORA: Chain.Zora,
    ZKSYNC: Chain.Zksync,
    UNICHAIN: Chain.Unichain,
    SONEIUM: Chain.Soneium,
    WORLDCHAIN: Chain.Worldchain,
    ETHEREUM_GOERLI: Chain.EthereumGoerli,
    ETHEREUM_SEPOLIA: Chain.EthereumSepolia,
    ARBITRUM_SEPOLIA: Chain.ArbitrumSepolia,
    BASE_SEPOLIA: Chain.BaseSepolia,
    ASTROCHAIN_SEPOLIA: Chain.AstrochainSepolia,
    MONAD_TESTNET: Chain.MonadTestnet,
    SOLANA: Chain.Solana,
    UNKNOWN_CHAIN: Chain.UnknownChain,
  }
  return chainMap[chainString.toUpperCase()] ?? null
}

/**
 * 从 Token ID 提取地址
 */
function extractAddressFromTokenId(tokenId: string): string {
  // Token ID 格式: "chainId:address" 或直接是地址
  if (tokenId.includes(':')) {
    return tokenId.split(':')[1]
  }
  return tokenId
}

/**
 * 加载检查点
 */
function loadCheckpoint(): Checkpoint | null {
  if (fs.existsSync(CHECKPOINT_FILE)) {
    try {
      const content = fs.readFileSync(CHECKPOINT_FILE, 'utf-8')
      return JSON.parse(content)
    } catch (error) {
      console.warn(`⚠️  无法读取检查点文件:`, error)
    }
  }
  return null
}

/**
 * 保存检查点
 */
function saveCheckpoint(checkpoint: Checkpoint): void {
  try {
    if (!fs.existsSync(CHECKPOINT_DIR)) {
      fs.mkdirSync(CHECKPOINT_DIR, { recursive: true })
    }
    fs.writeFileSync(CHECKPOINT_FILE, JSON.stringify(checkpoint, null, 2), 'utf-8')
  } catch (error) {
    console.warn(`⚠️  保存检查点失败:`, error)
  }
}

/**
 * 加载失败项
 */
function loadFailedItems(): FailedItem[] {
  if (fs.existsSync(FAILED_ITEMS_FILE)) {
    try {
      const content = fs.readFileSync(FAILED_ITEMS_FILE, 'utf-8')
      return JSON.parse(content)
    } catch (error) {
      console.warn(`⚠️  无法读取失败项文件:`, error)
    }
  }
  return []
}

/**
 * 保存失败项
 */
function saveFailedItems(failedItems: FailedItem[]): void {
  try {
    if (!fs.existsSync(CHECKPOINT_DIR)) {
      fs.mkdirSync(CHECKPOINT_DIR, { recursive: true })
    }
    fs.writeFileSync(FAILED_ITEMS_FILE, JSON.stringify(failedItems, null, 2), 'utf-8')
  } catch (error) {
    console.warn(`⚠️  保存失败项失败:`, error)
  }
}

/**
 * 清除检查点和失败项
 */
function clearCheckpoint(): void {
  try {
    if (fs.existsSync(CHECKPOINT_FILE)) {
      fs.unlinkSync(CHECKPOINT_FILE)
    }
    if (fs.existsSync(FAILED_ITEMS_FILE)) {
      fs.unlinkSync(FAILED_ITEMS_FILE)
    }
  } catch (error) {
    console.warn(`⚠️  清除检查点失败:`, error)
  }
}

/**
 * 转换子图 Token 数据为 LocalTokenDataSource 格式（带并发控制）
 */
async function transformTokenFromSubgraph(
  subgraphToken: any,
  chain: Chain,
  chainId: number,
  concurrencyLimiter: ConcurrencyLimiter,
  onProgress?: () => void
): Promise<LocalTokenDataSource> {
  const address = extractAddressFromTokenId(subgraphToken.id)
  const tokenId = `${chainId}:${address.toLowerCase()}`

  // 基础字段
  const token: LocalTokenDataSource = {
    id: tokenId,
    chainId,
    chain: chain,
    address: address.toLowerCase(),
    symbol: subgraphToken.symbol || null,
    name: subgraphToken.name || null,
    decimals: subgraphToken.decimals ? Number(subgraphToken.decimals) : 18,
    standard: 'ERC20',
    __typename: 'Token',
  }

  // 获取市场数据（使用并发控制）
  // 将 ServerChain 转换为前端 Chain 枚举类型，并使用 Currency.Usd
  try {
    const marketData = await concurrencyLimiter.execute(() =>
      getTokenMarketData(chain, address, Currency.Usd)
    )

    if (marketData && (marketData.price !== null || marketData.totalValueLocked !== null)) {
      const market: any = {
        id: `${tokenId}:market`,
        priceSource: 'SUBGRAPH_V3',
        __typename: 'TokenMarket',
      }

      if (marketData.price !== null) {
        market.price = {
          id: `${tokenId}:price`,
          value: marketData.price.value,
          currency: marketData.price.currency || 'USD',
          __typename: 'Amount',
        }
        // 快速访问字段（price 是 number 类型）
        token.price = marketData.price.value
      }

      if (marketData.totalValueLocked !== null) {
        market.totalValueLocked = {
          id: `${tokenId}:totalValueLocked`,
          value: marketData.totalValueLocked.value,
          currency: marketData.totalValueLocked.currency || 'USD',
          __typename: 'Amount',
        }
      }

      token.market = market
    }
  } catch (error) {
    logger.debug(`Failed to fetch market data for token ${address}:`, error)
    throw error // 重新抛出以便记录失败项
  }

  // 获取项目数据（可选，使用并发控制）
  // 将 ServerChain 转换为前端 Chain 枚举类型
  try {
    const projectData = await concurrencyLimiter.execute(() =>
      getTokenProjectData(chain, address)
    )
    if (projectData && projectData.id) {
      token.project = {
        id: projectData.id || tokenId,
        name: projectData.name || token.name || null,
        description: projectData.description || null,
        homepageUrl: projectData.homepageUrl || null,
        twitterName: projectData.twitterName || null,
        logoUrl: projectData.logo?.url || null,
        logo: projectData.logo ? {
          id: projectData.logo.id || `${tokenId}:logo`,
          url: projectData.logo.url,
          __typename: GraphQLTypename.Image,
        } : null,
        safetyLevel: projectData.safetyLevel || 'VERIFIED',
        isSpam: projectData.isSpam || false,
        spamCode: projectData.spamCode
          ? (typeof projectData.spamCode === 'string'
              ? (isNaN(parseInt(projectData.spamCode, 10)) ? null : parseInt(projectData.spamCode, 10))
              : (typeof projectData.spamCode === 'number' ? projectData.spamCode : null))
          : null,
        __typename: GraphQLTypename.TokenProject,
      }
    }
  } catch (error) {
    logger.debug(`Failed to fetch project data for token ${address}:`, error)
    // 项目数据失败不影响整体，不抛出错误
  }

  if (onProgress) {
    onProgress()
  }

  return token
}

/**
 * 转换子图 Pool 数据为 LocalPoolDataSource 格式
 */
function transformPoolFromSubgraph(
  subgraphPool: any,
  chain: Chain,
  chainId: number
): LocalPoolDataSource {
  const poolId = subgraphPool.id.toLowerCase()

  return {
    context: undefined,
    id: poolId,
    chain: chain,
    chainId,
    protocolVersion: 'V3',
    feeTier: subgraphPool.feeTier ? Number(subgraphPool.feeTier) : undefined,
    address: poolId,
    token0: {
      id: subgraphPool.token0.id.toLowerCase(),
      address: extractAddressFromTokenId(subgraphPool.token0.id).toLowerCase(),
      chain: chain,
      decimals: Number(subgraphPool.token0.decimals) || 18,
      name: subgraphPool.token0.name || '',
      symbol: subgraphPool.token0.symbol || '',
      standard: 'ERC20',
      __typename: 'Token',
    },
    token1: {
      id: subgraphPool.token1.id.toLowerCase(),
      address: extractAddressFromTokenId(subgraphPool.token1.id).toLowerCase(),
      chain: chain,
      decimals: Number(subgraphPool.token1.decimals) || 18,
      name: subgraphPool.token1.name || '',
      symbol: subgraphPool.token1.symbol || '',
      standard: 'ERC20',
      __typename: 'Token',
    },
    token0Supply: subgraphPool.totalValueLockedToken0 || '0',
    token1Supply: subgraphPool.totalValueLockedToken1 || '0',
    totalValueLockedUSD: subgraphPool.totalValueLockedUSD ? {
      id: `${poolId}:tvl`,
      value: parseFloat(subgraphPool.totalValueLockedUSD) || 0,
      currency: Currency.Usd,
      __typename: 'Amount',
    } : undefined,
    volume24h: subgraphPool.volumeUSD ? {
      id: `${poolId}:volume24h`,
      value: parseFloat(subgraphPool.volumeUSD) || 0,
      currency: Currency.Usd,
      __typename: 'Amount',
    } : undefined,
    txCount: subgraphPool.txCount ? Number(subgraphPool.txCount) : undefined,
    createdAtTimestamp: subgraphPool.createdAtTimestamp ? Number(subgraphPool.createdAtTimestamp) : undefined,
  }
}

/**
 * 从子图获取所有 Token（优化版：支持进度条、并发控制、断点续传）
 */
async function fetchAllTokensFromSubgraph(
  chain: Chain,
  limit: number,
  concurrency: number,
  checkpoint: Checkpoint | null,
  progressBar: any,
  onCheckpoint?: (checkpoint: Checkpoint) => void
): Promise<{ tokens: LocalTokenDataSource[]; failedItems: FailedItem[] }> {
  // 将 ServerChain 转换为前端 Chain 枚举类型
  const client = createChainApolloClient(chain)
  const allTokens: LocalTokenDataSource[] = []
  const failedItems: FailedItem[] = []
  const chainId = getChainId(chain)
  const concurrencyLimiter = new ConcurrencyLimiter(concurrency)

  // 从检查点恢复
  let skip = checkpoint?.tokenSkip || 0
  const processedIds = new Set(checkpoint?.processedTokenIds || [])

  let hasMore = true
  let processedCount = checkpoint?.tokensProcessed || 0

  if (!progressBar) {
    console.log(`📥 从子图获取 Token 数据 (链: ${chain}, 限制: ${limit}, 并发: ${concurrency})...`)
    if (checkpoint) {
      console.log(`  📍 从检查点恢复: 已处理 ${processedCount} 个 Token`)
    }
  }

  while (hasMore && allTokens.length + processedCount < limit) {
    const batchSize = Math.min(BATCH_SIZE, limit - allTokens.length - processedCount)

    // 重试逻辑
    let retryCount = 0
    let result: any = null
    let querySuccess = false

    while (retryCount <= MAX_RETRIES && !querySuccess) {
      try {
        result = await client.query({
        query: GET_ALL_TOKENS_QUERY,
        variables: {
          first: batchSize,
          skip,
        },
        fetchPolicy: 'network-only',
      })
        querySuccess = true
      } catch (error) {
        const isNetworkError = error instanceof Error && (
          error.message.includes('fetch failed') ||
          error.message.includes('ENOTFOUND') ||
          error.message.includes('timeout') ||
          error.message.includes('ECONNREFUSED') ||
          error.message.includes('ETIMEDOUT') ||
          error.message.includes('Connect Timeout')
        )

        if (isNetworkError && retryCount < MAX_RETRIES) {
          retryCount++
          const delay = RETRY_DELAY * retryCount // 指数退避
          if (!progressBar) {
            console.warn(`  ⚠️  网络错误，${delay}ms 后重试 (${retryCount}/${MAX_RETRIES})...`)
          }
          await new Promise(resolve => setTimeout(resolve, delay))
          continue
        } else {
          // 达到最大重试次数或非网络错误，抛出错误
          throw error
        }
      }
    }

    // 如果查询失败，处理错误
    if (!querySuccess) {
      continue
    }

    try {

      const tokens = result.data?.tokens || []

      if (tokens.length === 0) {
        hasMore = false
        break
      }

      // 过滤已处理的 Token
      const newTokens = tokens.filter((token: any) => {
        const tokenId = `${chainId}:${extractAddressFromTokenId(token.id).toLowerCase()}`
        return !processedIds.has(tokenId)
      })

      if (newTokens.length === 0) {
        // 所有 Token 都已处理过，跳过这一批
        skip += batchSize
        if (tokens.length < batchSize) {
          hasMore = false
        }
        continue
      }

      if (!progressBar) {
        console.log(`  ✓ 获取到 ${tokens.length} 个 Token，其中 ${newTokens.length} 个新 Token (总计: ${allTokens.length + processedCount + newTokens.length})`)
      }

      // 批量转换 Token（带并发控制）
      const transformPromises = newTokens.map(async (token: any) => {
        const address = extractAddressFromTokenId(token.id)
        const tokenId = `${chainId}:${address.toLowerCase()}`

        try {
          const transformed = await transformTokenFromSubgraph(
            token,
            chain,
            chainId,
            concurrencyLimiter,
            () => {
              processedCount++
              if (progressBar) {
                progressBar.update(processedCount, {
                  token: `${chain}:${address.substring(0, 8)}...`,
                  status: 'processing',
                })
              }
            }
          )

          processedIds.add(tokenId)
          return transformed
        } catch (error) {
          // 记录失败项
          failedItems.push({
            type: 'token',
            id: tokenId,
            address,
            error: error instanceof Error ? error.message : String(error),
            timestamp: new Date().toISOString(),
            retryCount: 0,
          })
          return null
        }
      })

      const transformedTokens = (await Promise.all(transformPromises)).filter(
        (t): t is LocalTokenDataSource => t !== null
      )

      allTokens.push(...transformedTokens)
      skip += batchSize

      // 保存检查点
      if (onCheckpoint && (processedCount % CHECKPOINT_INTERVAL === 0 || tokens.length < batchSize)) {
        const newCheckpoint: Checkpoint = {
          chain,
          tokenLimit: limit,
          poolLimit: checkpoint?.poolLimit || 0,
          tokensProcessed: processedCount,
          poolsProcessed: checkpoint?.poolsProcessed || 0,
          tokenSkip: skip,
          poolSkip: checkpoint?.poolSkip || 0,
          processedTokenIds: Array.from(processedIds),
          processedPoolIds: checkpoint?.processedPoolIds || [],
          startTime: checkpoint?.startTime || new Date().toISOString(),
          lastUpdateTime: new Date().toISOString(),
        }
        onCheckpoint(newCheckpoint)
      }

      // 如果返回的 Token 数量少于请求的数量，说明没有更多了
      if (tokens.length < batchSize) {
        hasMore = false
      }
    } catch (error) {
      const isNetworkError = error instanceof Error && (
        error.message.includes('fetch failed') ||
        error.message.includes('ENOTFOUND') ||
        error.message.includes('timeout') ||
        error.message.includes('ECONNREFUSED') ||
        error.message.includes('ETIMEDOUT') ||
        error.message.includes('Connect Timeout')
      )

      if (isNetworkError) {
        console.error(`  ✗ 网络错误，已重试 ${MAX_RETRIES} 次 (skip: ${skip}):`, error instanceof Error ? error.message : String(error))
        console.warn(`  ⚠️  跳过这一批，继续尝试下一批...`)
        // 记录失败项但继续尝试
        failedItems.push({
          type: 'token',
          id: `batch_${skip}_${skip + batchSize}`,
          address: `batch_${skip}`,
          error: error instanceof Error ? error.message : String(error),
          timestamp: new Date().toISOString(),
          retryCount: MAX_RETRIES,
        })
        skip += batchSize
        // 继续尝试，不设置 hasMore = false
      } else {
        console.error(`  ✗ 获取 Token 失败 (skip: ${skip}):`, error instanceof Error ? error.message : String(error))
      hasMore = false
      }
    }
  }

  // 等待所有并发任务完成
  await concurrencyLimiter.waitForAll()

  if (!progressBar) {
    console.log(`✅ 总共获取到 ${allTokens.length} 个 Token (失败: ${failedItems.length})`)
  }

  return { tokens: allTokens, failedItems }
}

/**
 * 从子图获取所有 Pool（优化版：支持进度条、断点续传）
 */
async function fetchAllPoolsFromSubgraph(
  chain: Chain,
  limit: number,
  checkpoint: Checkpoint | null,
  progressBar: any,
  onCheckpoint?: (checkpoint: Checkpoint) => void
): Promise<{ pools: LocalPoolDataSource[]; failedItems: FailedItem[] }> {
  // 将 ServerChain 转换为前端 Chain 枚举类型
  const client = createChainApolloClient(chain)
  const allPools: LocalPoolDataSource[] = []
  const failedItems: FailedItem[] = []
  const chainId = getChainId(chain)

  // 从检查点恢复
  let skip = checkpoint?.poolSkip || 0
  const processedIds = new Set(checkpoint?.processedPoolIds || [])
  let processedCount = checkpoint?.poolsProcessed || 0

  let hasMore = true

  if (!progressBar) {
    console.log(`📥 从子图获取 Pool 数据 (链: ${chain}, 限制: ${limit})...`)
    if (checkpoint) {
      console.log(`  📍 从检查点恢复: 已处理 ${processedCount} 个 Pool`)
    }
  }

  while (hasMore && allPools.length + processedCount < limit) {
    const batchSize = Math.min(BATCH_SIZE, limit - allPools.length - processedCount)

    // 重试逻辑
    let retryCount = 0
    let result: any = null
    let querySuccess = false

    while (retryCount <= MAX_RETRIES && !querySuccess) {
      try {
        result = await client.query({
        query: GET_ALL_V3_POOLS_QUERY,
        variables: {
          first: batchSize,
          skip,
        },
        fetchPolicy: 'network-only',
      })
        querySuccess = true
      } catch (error) {
        const isNetworkError = error instanceof Error && (
          error.message.includes('fetch failed') ||
          error.message.includes('ENOTFOUND') ||
          error.message.includes('timeout') ||
          error.message.includes('ECONNREFUSED') ||
          error.message.includes('ETIMEDOUT') ||
          error.message.includes('Connect Timeout')
        )

        if (isNetworkError && retryCount < MAX_RETRIES) {
          retryCount++
          const delay = RETRY_DELAY * retryCount // 指数退避
          if (!progressBar) {
            console.warn(`  ⚠️  网络错误，${delay}ms 后重试 (${retryCount}/${MAX_RETRIES})...`)
          }
          await new Promise(resolve => setTimeout(resolve, delay))
          continue
        } else {
          // 达到最大重试次数或非网络错误，抛出错误
          throw error
        }
      }
    }

    // 如果查询失败，处理错误
    if (!querySuccess) {
      continue
    }

    try {

      const pools = result.data?.pools || []

      if (pools.length === 0) {
        hasMore = false
        break
      }

      // 过滤已处理的 Pool
      const newPools = pools.filter((pool: any) => {
        const poolId = pool.id.toLowerCase()
        return !processedIds.has(poolId)
      })

      if (newPools.length === 0) {
        skip += batchSize
        if (pools.length < batchSize) {
          hasMore = false
        }
        continue
      }

      if (!progressBar) {
        console.log(`  ✓ 获取到 ${pools.length} 个 Pool，其中 ${newPools.length} 个新 Pool (总计: ${allPools.length + processedCount + newPools.length})`)
      }

      // 转换 Pool
      const transformedPools = newPools.map((pool: any) => {
        try {
          const transformed = transformPoolFromSubgraph(pool, chain, chainId)
          processedIds.add(transformed.id)
          processedCount++
          if (progressBar) {
            progressBar.update(processedCount, {
              pool: `${chain}:${pool.id.substring(0, 8)}...`,
              status: 'processing',
            })
          }
          return transformed
        } catch (error) {
          failedItems.push({
            type: 'pool',
            id: pool.id,
            error: error instanceof Error ? error.message : String(error),
            timestamp: new Date().toISOString(),
            retryCount: 0,
          })
          return null
        }
      }).filter((p: LocalPoolDataSource | null): p is LocalPoolDataSource => p !== null)

      allPools.push(...transformedPools)
      skip += batchSize

      // 保存检查点
      if (onCheckpoint && (processedCount % CHECKPOINT_INTERVAL === 0 || pools.length < batchSize)) {
        const newCheckpoint: Checkpoint = {
          chain,
          tokenLimit: checkpoint?.tokenLimit || 0,
          poolLimit: limit,
          tokensProcessed: checkpoint?.tokensProcessed || 0,
          poolsProcessed: processedCount,
          tokenSkip: checkpoint?.tokenSkip || 0,
          poolSkip: skip,
          processedTokenIds: checkpoint?.processedTokenIds || [],
          processedPoolIds: Array.from(processedIds),
          startTime: checkpoint?.startTime || new Date().toISOString(),
          lastUpdateTime: new Date().toISOString(),
        }
        onCheckpoint(newCheckpoint)
      }

      // 如果返回的 Pool 数量少于请求的数量，说明没有更多了
      if (pools.length < batchSize) {
        hasMore = false
      }
    } catch (error) {
      const isNetworkError = error instanceof Error && (
        error.message.includes('fetch failed') ||
        error.message.includes('ENOTFOUND') ||
        error.message.includes('timeout') ||
        error.message.includes('ECONNREFUSED') ||
        error.message.includes('ETIMEDOUT') ||
        error.message.includes('Connect Timeout')
      )

      if (isNetworkError) {
        console.error(`  ✗ 网络错误，已重试 ${MAX_RETRIES} 次 (skip: ${skip}):`, error instanceof Error ? error.message : String(error))
        console.warn(`  ⚠️  跳过这一批，继续尝试下一批...`)
        // 记录失败项但继续尝试
        failedItems.push({
          type: 'pool',
          id: `batch_${skip}_${skip + batchSize}`,
          error: error instanceof Error ? error.message : String(error),
          timestamp: new Date().toISOString(),
          retryCount: MAX_RETRIES,
        })
        skip += batchSize
        // 继续尝试，不设置 hasMore = false
      } else {
        console.error(`  ✗ 获取 Pool 失败 (skip: ${skip}):`, error instanceof Error ? error.message : String(error))
      hasMore = false
      }
    }
  }

  if (!progressBar) {
    console.log(`✅ 总共获取到 ${allPools.length} 个 Pool (失败: ${failedItems.length})`)
  }

  return { pools: allPools, failedItems }
}

/**
 * 加载现有的 unifiedDataSource.json（如果存在）
 */
function loadExistingUnifiedDataSource(): any {
  if (fs.existsSync(OUTPUT_FILE)) {
    try {
      const content = fs.readFileSync(OUTPUT_FILE, 'utf-8')
      return JSON.parse(content)
    } catch (error) {
      console.warn(`⚠️  无法读取现有 unifiedDataSource.json:`, error)
    }
  }
  return null
}

/**
 * 主同步函数（优化版）
 */
async function syncFromSubgraphToUnified(options: {
  chain?: Chain
  tokenLimit?: number
  poolLimit?: number
  merge?: boolean
  concurrency?: number
  resume?: boolean
  clearCheckpoint?: boolean
} = {}) {
  const {
    chain = DEFAULT_CHAIN,
    tokenLimit = DEFAULT_TOKEN_LIMIT,
    poolLimit = DEFAULT_POOL_LIMIT,
    merge = false,
    concurrency = DEFAULT_CONCURRENCY,
    resume = false,
    clearCheckpoint: shouldClearCheckpoint = false,
  } = options

  // 清除检查点（如果指定）
  if (shouldClearCheckpoint) {
    clearCheckpoint()
    console.log('🗑️  已清除检查点')
  }

  // 加载检查点
  let checkpoint: Checkpoint | null = null
  if (resume) {
    checkpoint = loadCheckpoint()
    if (checkpoint) {
      console.log('📍 从检查点恢复同步')
      console.log(`  已处理 Token: ${checkpoint.tokensProcessed}/${checkpoint.tokenLimit}`)
      console.log(`  已处理 Pool: ${checkpoint.poolsProcessed}/${checkpoint.poolLimit}`)
      console.log(`  开始时间: ${checkpoint.startTime}`)
      console.log(`  最后更新: ${checkpoint.lastUpdateTime}`)
    } else {
      console.log('⚠️  未找到检查点，从头开始同步')
    }
  }

  console.log('='.repeat(80))
  console.log('从子图同步数据到 unifiedDataSource.json（优化版）')
  console.log('='.repeat(80))
  console.log()
  console.log(`配置:`)
  console.log(`  链: ${chain}`)
  console.log(`  Token 限制: ${tokenLimit}`)
  console.log(`  Pool 限制: ${poolLimit}`)
  console.log(`  并发数: ${concurrency}`)
  console.log(`  合并模式: ${merge ? '是' : '否'}`)
  console.log(`  断点续传: ${resume ? '是' : '否'}`)
  console.log()

  // 加载现有数据（如果启用合并模式）
  let existingData: any = null
  if (merge) {
    existingData = loadExistingUnifiedDataSource()
    if (existingData) {
      console.log(`📂 加载现有数据: ${existingData.tokens?.length || 0} 个 Token, ${existingData.pools?.length || 0} 个 Pool`)
    }
  }

  // 初始化进度条
  let progressBar: any = null
  const totalTasks = tokenLimit + poolLimit
  if (cliProgress) {
    progressBar = new cliProgress.SingleBar({
      format: '进度 |{bar}| {percentage}% | {value}/{total} | ETA: {eta}s | {token} {pool}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    })
    progressBar.start(totalTasks, checkpoint ? (checkpoint.tokensProcessed + checkpoint.poolsProcessed) : 0, {
      token: '',
      pool: '',
      status: 'starting',
    })
  }

  // 检查点回调
  const onCheckpoint = (newCheckpoint: Checkpoint) => {
    saveCheckpoint(newCheckpoint)
    if (!progressBar) {
      console.log(`  💾 检查点已保存: ${newCheckpoint.tokensProcessed} 个 Token, ${newCheckpoint.poolsProcessed} 个 Pool`)
    }
  }

  // 1. 获取 Token 数据
  console.log()
  const { tokens, failedItems: tokenFailedItems } = await fetchAllTokensFromSubgraph(
    chain,
    tokenLimit,
    concurrency,
    checkpoint,
    progressBar,
    onCheckpoint
  )

  // 2. 获取 Pool 数据
  console.log()
  const { pools, failedItems: poolFailedItems } = await fetchAllPoolsFromSubgraph(
    chain,
    poolLimit,
    checkpoint,
    progressBar,
    onCheckpoint
  )

  // 合并所有失败项
  const allFailedItems = [...tokenFailedItems, ...poolFailedItems]
  if (allFailedItems.length > 0) {
    const existingFailedItems = loadFailedItems()
    saveFailedItems([...existingFailedItems, ...allFailedItems])
    console.log(`⚠️  有 ${allFailedItems.length} 个项目失败，已保存到 ${FAILED_ITEMS_FILE}`)
  }

  // 停止进度条
  if (progressBar) {
    progressBar.stop()
    console.log()
  }

  // 3. 构建统一数据源
  const unifiedData = {
    metadata: {
      version: '1.0.0',
      generatedAt: new Date().toISOString(),
      description: `从子图自动同步的数据 (链: ${chain})`,
      source: 'subgraph',
      chain,
      syncOptions: {
        concurrency,
        resume,
        checkpointUsed: !!checkpoint,
      },
    },
    tokens: merge && existingData?.tokens
      ? [...existingData.tokens, ...tokens]
      : tokens,
    pools: merge && existingData?.pools
      ? [...existingData.pools, ...pools]
      : pools,
    portfolios: merge && existingData?.portfolios
      ? existingData.portfolios
      : [],
    historical: merge && existingData?.historical
      ? existingData.historical
      : undefined,
  }

  // 4. 保存到文件
  console.log()
  console.log('💾 保存到 unifiedDataSource.json...')

  // 确保目录存在
  if (!fs.existsSync(WEB_DATA_DIR)) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
  }

  try {
    fs.writeFileSync(
      OUTPUT_FILE,
      JSON.stringify(unifiedData, null, 2),
      'utf-8'
    )

    const fileSize = fs.statSync(OUTPUT_FILE).size
    console.log(`✅ 成功保存到: ${path.relative(process.cwd(), OUTPUT_FILE)}`)
    console.log(`  文件大小: ${(fileSize / 1024 / 1024).toFixed(2)} MB`)
    console.log(`  Token 数量: ${unifiedData.tokens.length}`)
    console.log(`  Pool 数量: ${unifiedData.pools.length}`)
    console.log(`  失败项数量: ${allFailedItems.length}`)

    // 清除检查点（同步成功）
    clearCheckpoint()
    console.log(`  ✅ 检查点已清除`)
  } catch (error) {
    console.error(`✗ 保存失败:`, error)
    process.exit(1)
  }

  console.log()
  console.log('='.repeat(80))
  console.log('✅ 同步完成')
  console.log('='.repeat(80))
}

// 如果直接运行此脚本
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('syncFromSubgraphToUnified.ts') ||
    process.argv[1]?.endsWith('syncFromSubgraphToUnified.js')) {

  // 解析命令行参数
  const args = process.argv.slice(2)
  const options: {
    chain?: Chain
    tokenLimit?: number
    poolLimit?: number
    merge?: boolean
    concurrency?: number
    resume?: boolean
    clearCheckpoint?: boolean
  } = {}

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--chain' && args[i + 1]) {
      const parsedChain = parseChain(args[i + 1])
      if (parsedChain) {
        options.chain = parsedChain
      } else {
        console.error(`Invalid chain: ${args[i + 1]}`)
        process.exit(1)
      }
      i++
    } else if (arg === '--token-limit' && args[i + 1]) {
      options.tokenLimit = parseInt(args[i + 1], 10)
      i++
    } else if (arg === '--pool-limit' && args[i + 1]) {
      options.poolLimit = parseInt(args[i + 1], 10)
      i++
    } else if (arg === '--merge') {
      options.merge = true
    } else if (arg === '--concurrency' && args[i + 1]) {
      options.concurrency = parseInt(args[i + 1], 10)
      i++
    } else if (arg === '--resume') {
      options.resume = true
    } else if (arg === '--clear-checkpoint') {
      options.clearCheckpoint = true
    }
  }

  syncFromSubgraphToUnified(options).catch((error) => {
    console.error('同步失败:', error)
    process.exit(1)
  })
}

export { syncFromSubgraphToUnified }
