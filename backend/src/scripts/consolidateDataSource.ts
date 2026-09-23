/**
 * 数据源整合脚本
 *
 * 目标：
 * 1. 整合 backend/src/web 目录下的所有数据源文件
 * 2. 生成统一的 unifiedDataSource.json 文件
 * 3. 确保数据源完全匹配 backend/src/types/dataSource.types.ts 中的类型定义
 * 4. 移除所有 any 和 unknown 类型，使用严格的类型定义
 *
 * 使用方法：
 *   tsx backend/src/scripts/consolidateDataSource.ts
 *   node --loader ts-node/esm backend/src/scripts/consolidateDataSource.ts
 *
 * 可选环境变量：
 *   CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH=1 — 对 localPools 中 V4 bytes32 池逐条查子图并写回 rewardsCampaign（见 rewardsService.fetchV4PoolRewardsCampaignFromSubgraph）
 *   CONSOLIDATE_V4_REWARDS_CONCURRENCY — 并发数，默认 4
 *   UNIFIED_DATA_SOURCE_EXCLUDE_POOLS=1 — 不把 pools 写入 unifiedDataSource.json（默认会写入）
 *   UNIFIED_DATA_SOURCE_INCLUDE_POOLS=0|false — 兼容旧开关：显式关闭写入 unified
 *   DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD=1 — 禁止 GraphQL 模块加载后调度缓存清理（yarn consolidate 已默认设置）
 *   BACKEND_CLI_QUIET_STARTUP=1 — 跳过开发环境 / GraphQL 配置块 console（yarn consolidate 已默认设置）
 *   CONSOLIDATE_LOG_REJECTED_TOKENS=1 — 逐条打印未通过校验的 token 及原因
 *   CONSOLIDATE_LOG_REJECTED_POOLS=1 — 逐条打印未通过校验的 pool 及原因
 *   CONSOLIDATE_DROP_V3V4_POOLS_WITH_ZERO_LIQUIDITY=1 — 剔除流动性归一为 0 的 V3/V4 池（默认保留；可减小 unified 体积）
 *   CONSOLIDATE_SKIP_POOL_DRIVEN_TOKEN_MARKET=1 — 跳过从 pools 聚合写入 token.market（volume/TVL/多周期估算）
 *   CONSOLIDATE_SKIP_DENSIFY_HISTORICAL_PRICE_STUBS=1 — 关闭对 historical.price 仅 2 点序列的加密插桩（默认开启、按日插点）
 *   CONSOLIDATE_DENSIFY_HISTORICAL_PRICE_STUBS=0|false — 同上，显式关闭（兼容旧开关语义）
 *   CONSOLIDATE_HISTORICAL_PRICE_DENSIFY_STEP_SEC — 插点步长（秒），默认 86400（每日）；过长区间会按 CONSOLIDATE_HISTORICAL_PRICE_DENSIFY_MAX_POINTS 均匀重采样
 *   CONSOLIDATE_HISTORICAL_PRICE_DENSIFY_MAX_POINTS — 两锚点之间最多插入的中间点数，默认 400
 *   CONSOLIDATE_SKIP_WRITE_ENRICHED_LOCAL_TOKENS=1 — 不写回 localTokens.json（默认在 consolidate 结束后写回 enrich 后的 tokens）
 *   CONSOLIDATE_WRITE_ENRICHED_LOCAL_TOKENS=0|false — 显式关闭写回（兼容旧变量名）
 *   poolIdToAddress — consolidate 会从 localPools 推导 V2/V3 poolId→address 并写入 unifiedDataSource.json（含官方 mainnet hub 池 overlay）
 */

import fs from 'fs'
import { classifyTokenInfoFieldReject } from './tokenInfoConsolidateValidation.js'
import { config } from '../config/env.js'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import path from 'path'
import type {
  LocalTokenDataSource,
  LocalPoolDataSource,
  LocalPortfolioDataSource,
  NFTAssetDataSourceStructure,
  HistoricalTVLDataPointStructure,
  HistoricalPriceDataPointStructure,
  HistoricalVolumeDataPointStructure,
  HistoricalProtocolStatsDataPointStructure,
  LocalTransactionDataSource,
  FeeData,
  RewardsCampaignData,
  TokenListDataSource,
  TokenListToken,
  UnifiedDataSourceStructure,
  UnifiedDataSourceMetadata,
  VersionInfo,
  ActivityDataSource,
  LocalFeeDataSource,
  ExtensionMap,
  ExtensionValue,
  Amount,
  StablecoinsDataSource,
  ProtectionInfo,
} from '../types/dataSource.types.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename, ProtocolVersion } from '../types/graphql.js'
import { getChainId, createChainApolloClient } from '../graphql/client.js'
import { fetchV4PoolRewardsCampaignFromSubgraph } from '../graphql/services/rewardsService.js'
import { GET_V4_POOL_QUERY } from '../graphql/queries/poolQueries.js'
import { cleanFeeTier } from '../graphql/utils/cleanup.js'
import {
  validateChainFromChainIdSafe,
  validateChain,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  validateV4PoolId,
  isValidAddress,
  resolveGraphqlChainFromTokenFields,
} from '../graphql/utils/validation.js'
import { isUniverseChainId } from '../constants/universeChains.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { keccak256, encodeAbiParameters } from 'viem'
import { validateAgainstGeneratedInterfaces } from './validateAgainstGeneratedInterfaces.js'
import { alignChainFieldsFromChainIdInPlace } from './unifiedDataSourceChainAlignment.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { toBigIntSafeString } from '../services/quoteService.calculations.js'
import { enrichTokenMarketFromPoolsAggregation } from './enrichTokenMarketFromPools.js'
import { enrichTokenMarketFromHistoricalPrice } from './enrichTokenMarketFromHistorical.js'
import { extractPlausiblePoolDayVolumeUsd } from '../graphql/utils/poolVolumeUsd.js'
import { buildPoolIdToAddressMapAllChains } from '../config/buildPoolIdToAddressMap.js'

// 路径配置
const WEB_DATA_DIR = getBackendWebDir()
const OUTPUT_FILE = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')

// 基础 URL 配置：用于将相对路径转换为完整的绝对 URI
// 使用 config.domain（从 .env.defaults 的 DOMAIN 读取，默认 http://localhost:3000）
// 生产部署时需设置 DOMAIN=https://app.uniswap.org 或实际访问域名
const BASE_URL = (config.domain || process.env.DOMAIN || process.env.BASE_URL || process.env.PUBLIC_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '')

/**
 * 所有类型定义已从 dataSource.types.ts 统一导入
 * 包括：VersionInfo, UnifiedDataSourceMetadata, UnifiedDataSourceStructure, ActivityDataSource
 * 确保类型定义的一致性
 */

/**
 * 统一数据源结构类型别名
 * 使用从 dataSource.types.ts 导入的类型定义
 * 用于本地构建时的类型检查
 */
type UnifiedDataSourceStructureLocal = UnifiedDataSourceStructure

/**
 * Schema 允许的 Chain 值列表
 * 与 `dataSource.types.ts` / `SUPPORTED_CHAINS_FOR_LOCAL_DATA` 的链集合对齐
 *
 * ✅ 使用 validation.ts 中的 SUPPORTED_CHAINS_FOR_LOCAL_DATA 作为基础，
 * 但添加 UnknownChain 和 Solana（如果不在列表中）以满足 schema 要求
 */
const SCHEMA_ALLOWED_CHAINS: readonly Chain[] = [
  ...SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  Chain.UnknownChain,
  // 确保 Solana 在列表中（如果不在 SUPPORTED_CHAINS_FOR_LOCAL_DATA 中）
  ...(SUPPORTED_CHAINS_FOR_LOCAL_DATA.includes(Chain.Solana) ? [] : [Chain.Solana]),
] as const

/**
 * 测试网到主网的映射
 * 将不支持的测试网 chain 值映射到对应的主网
 *
 * ✅ 这个映射用于数据源整合，将测试网数据映射到主网以便统一处理
 */
const TESTNET_TO_MAINNET_MAP: Partial<Record<Chain, Chain>> = {
  [Chain.EthereumGoerli]: Chain.Ethereum,
  [Chain.EthereumSepolia]: Chain.Ethereum,
  [Chain.ArbitrumSepolia]: Chain.Arbitrum,
  [Chain.BaseSepolia]: Chain.Base,
  [Chain.AstrochainSepolia]: Chain.Ethereum,
  [Chain.Monad]: Chain.Ethereum,
}

/**
 * 验证并规范化 Chain 值，确保符合 schema
 * 如果 chain 值不在允许列表中，尝试映射到主网或返回 UNKNOWN_CHAIN
 *
 * ✅ 优化：使用 validation.ts 中的现有函数，避免重复代码
 */
function validateAndNormalizeChain(chain: Chain | string | number | undefined, chainId?: number): Chain {
  if (typeof chain === 'number') {
    return validateAndNormalizeChain(undefined, chainId ?? chain)
  }
  if (typeof chain === 'string' && /^\d+$/.test(chain.trim())) {
    return validateAndNormalizeChain(undefined, chainId ?? Number.parseInt(chain.trim(), 10))
  }

  // 如果没有 chain 值，尝试从 chainId 获取
  if (!chain) {
    if (chainId) {
      // ✅ 使用 validation.ts 中的 validateChainFromChainIdSafe
      const chainFromId = validateChainFromChainIdSafe(chainId, 'chainId')
      if (chainFromId && SCHEMA_ALLOWED_CHAINS.includes(chainFromId)) {
        return chainFromId
      }
    }
    return Chain.UnknownChain
  }

  // 如果 chain 是字符串，先验证并转换为 Chain 枚举
  let chainEnum: Chain
  if (typeof chain === 'string') {
    try {
      // ✅ 使用 validation.ts 中的 validateChain 进行验证
      chainEnum = validateChain(chain, 'chain')
    } catch {
      // 如果验证失败，尝试从 chainId 获取
      if (chainId) {
        const chainFromId = validateChainFromChainIdSafe(chainId, 'chainId')
        if (chainFromId && SCHEMA_ALLOWED_CHAINS.includes(chainFromId)) {
          return chainFromId
        }
      }
      return Chain.UnknownChain
    }
  } else {
    chainEnum = chain
  }

  // 检查是否在允许列表中
  if (SCHEMA_ALLOWED_CHAINS.includes(chainEnum)) {
    return chainEnum
  }

  // 如果不在允许列表中，尝试从测试网映射到主网
  if (TESTNET_TO_MAINNET_MAP[chainEnum]) {
    const mainnetChain = TESTNET_TO_MAINNET_MAP[chainEnum]!
    if (SCHEMA_ALLOWED_CHAINS.includes(mainnetChain)) {
      return mainnetChain
    }
  }

  // 如果 chainId 存在，尝试从 chainId 获取有效的 chain
  if (chainId) {
    // ✅ 使用 validation.ts 中的 validateChainFromChainIdSafe
    const chainFromId = validateChainFromChainIdSafe(chainId, 'chainId')
    if (chainFromId && SCHEMA_ALLOWED_CHAINS.includes(chainFromId)) {
      return chainFromId
    }
  }

  // 最后返回 UNKNOWN_CHAIN
  return Chain.UnknownChain
}


/**
 * 类型守卫：检查是否为 LocalFeeDataSource 数组
 */
function isLocalFeeDataSourceArray(data: unknown): data is LocalFeeDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 || (typeof data[0] === 'object' && data[0] !== null && 'chain' in data[0] && 'chainId' in data[0] && 'address' in data[0] && 'id' in data[0] && 'sellFeeBps' in data[0] && 'buyFeeBps' in data[0] && 'feeTakenOnTransfer' in data[0] && 'externalTransferFailed' in data[0] && 'sellReverted' in data[0])))
}

/**
 * 类型守卫：检查是否为单个 LocalTokenDataSource
 */
function isLocalTokenDataSource(data: unknown): data is LocalTokenDataSource {
  return (
    typeof data === 'object' &&
    data !== null &&
    ('chain' in data || 'chainId' in data)
  )
}

function isLocalTokenDataSourceArray(data: unknown): data is LocalTokenDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 || (typeof data[0] === 'object' && data[0] !== null && ('chain' in data[0] || 'chainId' in data[0])))
  )
}

/**
 * 类型守卫：检查是否为 LocalPoolDataSource 数组
 */
function isLocalPoolDataSourceArray(data: unknown): data is LocalPoolDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 || (typeof data[0] === 'object' && data[0] !== null && 'protocolVersion' in data[0] && 'token0' in data[0]))
  )
}

/**
 * 类型守卫：检查是否为 LocalPortfolioDataSource 数组
 */
function isLocalPortfolioDataSourceArray(data: unknown): data is LocalPortfolioDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 || (typeof data[0] === 'object' && data[0] !== null && 'ownerAddress' in data[0]))
  )
}


/**
 * 类型守卫：检查是否为 NFT 数据数组（直接数组格式）
 */
function isNFTAssetDataSourceArray(data: unknown): data is NFTAssetDataSourceStructure[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 ||
      (typeof data[0] === 'object' &&
        data[0] !== null &&
        ('id' in data[0] || 'tokenId' in data[0] || 'collection' in data[0])))
  )
}

/**
 * 类型守卫：检查是否为包装的 NFT 数据结构 { data: NFTAssetDataSource[] }
 */
function isWrappedNftData(data: unknown): data is { data: NFTAssetDataSourceStructure[] } {
  if (
    typeof data !== 'object' ||
    data === null ||
    Array.isArray(data) ||
    !('data' in data)
  ) {
    return false
  }

  const wrappedData = data as { data: unknown }
  if (!Array.isArray(wrappedData.data)) {
    return false
  }

  const dataArray = wrappedData.data
  if (dataArray.length === 0) {
    return true
  }

  const firstItem = dataArray[0]
  return (
    typeof firstItem === 'object' &&
    firstItem !== null &&
    ('id' in firstItem || 'tokenId' in firstItem || 'collection' in firstItem)
  )
}

/**
 * 类型守卫：检查是否为 NFT 数据（支持两种格式：包装格式或直接数组格式）
 */
function isNFTData(
  data: unknown
): data is { data: NFTAssetDataSourceStructure[] } | NFTAssetDataSourceStructure[] {
  return isWrappedNftData(data) || isNFTAssetDataSourceArray(data)
}

/**
 * 类型守卫：检查是否为历史 TVL 数据结构
 */
function isHistoricalTVLData(
  data: unknown
): data is Record<string, Record<string, Array<HistoricalTVLDataPointStructure>>> {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    Object.values(data).every(
      (chainData) =>
        typeof chainData === 'object' &&
        chainData !== null &&
        !Array.isArray(chainData) &&
        Object.values(chainData).every(
          (tokenData) => Array.isArray(tokenData) && (tokenData.length === 0 || 'timestamp' in tokenData[0])
        )
    )
  )
}

/**
 * 类型守卫：检查是否为历史价格数据结构
 */
function isHistoricalPriceData(
  data: unknown
): data is Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>> {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    Object.values(data).every(
      (chainData) =>
        typeof chainData === 'object' &&
        chainData !== null &&
        !Array.isArray(chainData) &&
        Object.values(chainData).every(
          (tokenData) => Array.isArray(tokenData) && (tokenData.length === 0 || 'timestamp' in tokenData[0])
        )
    )
  )
}

/**
 * 类型守卫：检查是否为历史交易量数据结构
 * 实际文件格式: Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
 * (嵌套结构：chainId -> tokenAddress -> HistoricalVolumeDataPoint[])
 */
function isHistoricalVolumeData(
  data: unknown
): data is Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>> {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    Object.values(data).every(
      (chainData) =>
        typeof chainData === 'object' &&
        chainData !== null &&
        !Array.isArray(chainData) &&
        Object.values(chainData).every(
          (tokenData) => Array.isArray(tokenData) && (tokenData.length === 0 || 'timestamp' in tokenData[0])
        )
    )
  )
}

/**
 * 类型守卫：检查是否为历史协议统计数据结构
 * 实际文件格式: Record<string, Array<HistoricalProtocolStatsDataPoint>>
 * (单层数组，不是嵌套数组)
 */
function isHistoricalProtocolStatsData(
  data: unknown
): data is Record<string, Array<HistoricalProtocolStatsDataPointStructure>> {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    Object.values(data).every(
      (chainData) =>
        Array.isArray(chainData) &&
        (chainData.length === 0 ||
          (typeof chainData[0] === 'object' &&
            chainData[0] !== null &&
            'timestamp' in chainData[0] &&
            'tvl' in chainData[0] &&
            'volume' in chainData[0]))
    )
  )
}

/**
 * 类型守卫：检查是否为交易数据数组
 */
function isLocalTransactionDataSourceArray(data: unknown): data is LocalTransactionDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 ||
      (typeof data[0] === 'object' &&
        data[0] !== null &&
        ('hash' in data[0] || 'transactionHash' in data[0] || 'id' in data[0])))
  )
}

/**
 * 类型守卫：检查是否为 FeeData 数组（含空数组或元素为 FeeData 形状的对象）
 * 用于 token.feeData 可能为单对象或数组时的规范化
 */
function isFeeDataArray(data: unknown): data is FeeData[] {
  if (!Array.isArray(data)) {return false}
  if (data.length === 0) {return true}
  const first = data[0]
  return (
    typeof first === 'object' &&
    first !== null &&
    ('sellFeeBps' in first || 'buyFeeBps' in first || 'feeTakenOnTransfer' in first || 'address' in first || 'chain' in first)
  )
}

/**
 * 从 LocalFeeDataSource 提取仅 FeeData 字段（供 token.feeData 使用）
 */
function feeDataFieldsOnly(entry: LocalFeeDataSource): FeeData {
  return {
    sellFeeBps: entry.sellFeeBps ?? undefined,
    buyFeeBps: entry.buyFeeBps ?? undefined,
    feeTakenOnTransfer: entry.feeTakenOnTransfer ?? undefined,
    externalTransferFailed: entry.externalTransferFailed ?? undefined,
    sellReverted: entry.sellReverted ?? undefined,
    __typename: entry.__typename ?? GraphQLTypename.FeeData,
  }
}

/**
 * 从 token 身份 + FeeData 构建 LocalFeeDataSource 条目（供 feeData 数组使用）
 */
function toLocalFeeDataSource(
  chain: Chain,
  chainId: number,
  address: string,
  id: string,
  feeData: FeeData,
  protectionInfo?: ProtectionInfo
): LocalFeeDataSource {
  return {
    chain,
    chainId,
    address: address.toLowerCase(),
    id: id || `${chainId}:${address.toLowerCase()}`,
    sellFeeBps: feeData.sellFeeBps ?? null,
    buyFeeBps: feeData.buyFeeBps ?? null,
    feeTakenOnTransfer: feeData.feeTakenOnTransfer ?? null,
    externalTransferFailed: feeData.externalTransferFailed ?? null,
    sellReverted: feeData.sellReverted ?? null,
    __typename: feeData.__typename ?? GraphQLTypename.FeeData,
    ...(protectionInfo ? { protectionInfo } : {}),
  }
}

/**
 * 统一 feeData：localFeeData.json（独立数组）与 token 内嵌 feeData 双向同步
 * - feeData 数组中有、token 中没有 → 写入 token.feeData
 * - token 中有、feeData 数组中没有 → 追加到 feeData 数组
 * 保证 getLocalFeeData 无论从 tokens[].feeData 还是 feeData 数组查找都能得到一致数据
 */
function unifyFeeData(unifiedData: UnifiedDataSourceStructureLocal): void {
  if (!unifiedData.tokens || unifiedData.tokens.length === 0) {return}

  if (!unifiedData.feeData) {
    unifiedData.feeData = []
  }

  const feeDataMap = new Map<string, FeeData>()
  for (const fd of unifiedData.feeData) {
    const chainId = fd.chainId ?? (fd.chain ? getChainId(fd.chain as Chain) : null)
    if (chainId == null) {continue}
    const addr = (fd.address ?? (fd as LocalFeeDataSource & { tokenAddress?: string }).tokenAddress ?? '').toLowerCase()
    if (!addr) {continue}
    const key = `${chainId}:${addr}`
    feeDataMap.set(key, feeDataFieldsOnly(fd as LocalFeeDataSource))
  }

  const feeDataKeys = new Set(feeDataMap.keys())

  let filledFromArray = 0
  let addedFromToken = 0

  for (const token of unifiedData.tokens) {
    const chainId = token.chainId ?? (token.chain ? getChainId(token.chain as Chain) : null)
    const address = token.address?.toLowerCase() ?? ''
    if (chainId == null || !address) {continue}
    const key = `${chainId}:${address}`

    if (!token.feeData && feeDataMap.has(key)) {
      token.feeData = feeDataMap.get(key)!
      filledFromArray++
    }

    if (token.feeData && !feeDataKeys.has(key)) {
      const chain = (token.chain ?? validateAndNormalizeChain(undefined, chainId)) as Chain
      const id = token.id ?? `${chainId}:${address}`
      unifiedData.feeData!.push(toLocalFeeDataSource(chain, chainId, address, id, token.feeData))
      feeDataKeys.add(key)
      addedFromToken++
    }
  }

  if (filledFromArray > 0 || addedFromToken > 0) {
    console.log(
      `  ✓ 统一 feeData: ${filledFromArray} 个 token 从 feeData 数组补全, ${addedFromToken} 个 token 内嵌 feeData 写入数组, 共 ${unifiedData.feeData!.length} 条`
    )
  }
}

/**
 * 统一 protectionInfo：localFeeData.json / feeData[] 与 token 内嵌 protectionInfo 双向同步
 */
function unifyProtectionInfo(unifiedData: UnifiedDataSourceStructureLocal): void {
  if (!unifiedData.tokens || unifiedData.tokens.length === 0) {
    return
  }
  if (!unifiedData.feeData) {
    unifiedData.feeData = []
  }

  const protectionByKey = new Map<string, ProtectionInfo>()
  for (const fd of unifiedData.feeData) {
    const chainId = fd.chainId ?? (fd.chain ? getChainId(fd.chain as Chain) : null)
    if (chainId == null || !fd.protectionInfo?.result) {
      continue
    }
    const addr = (fd.address ?? '').toLowerCase()
    if (!addr) {
      continue
    }
    protectionByKey.set(`${chainId}:${addr}`, fd.protectionInfo)
  }

  let filledFromArray = 0
  let addedFromToken = 0

  for (const token of unifiedData.tokens) {
    const chainId = token.chainId ?? (token.chain ? getChainId(token.chain as Chain) : null)
    const address = token.address?.toLowerCase() ?? ''
    if (chainId == null || !address) {
      continue
    }
    const key = `${chainId}:${address}`

    if (!token.protectionInfo && protectionByKey.has(key)) {
      token.protectionInfo = protectionByKey.get(key)!
      filledFromArray++
    }

    if (token.protectionInfo?.result && !protectionByKey.has(key)) {
      const chain = (token.chain ?? validateAndNormalizeChain(undefined, chainId)) as Chain
      const id = token.id ?? `${chainId}:${address}`
      let row = unifiedData.feeData!.find(
        (fd) => fd.chainId === chainId && fd.address?.toLowerCase() === address,
      )
      const feeFields: FeeData = token.feeData ?? {
        sellFeeBps: null,
        buyFeeBps: null,
        feeTakenOnTransfer: null,
        externalTransferFailed: null,
        sellReverted: null,
        __typename: GraphQLTypename.FeeData,
      }
      if (!row) {
        row = toLocalFeeDataSource(chain, chainId, address, id, feeFields, token.protectionInfo)
        unifiedData.feeData!.push(row)
      } else {
        row.protectionInfo = token.protectionInfo
        if (token.feeData) {
          row.sellFeeBps = token.feeData.sellFeeBps ?? row.sellFeeBps ?? null
          row.buyFeeBps = token.feeData.buyFeeBps ?? row.buyFeeBps ?? null
        }
      }
      protectionByKey.set(key, token.protectionInfo)
      addedFromToken++
    }
  }

  if (filledFromArray > 0 || addedFromToken > 0) {
    console.log(
      `  ✓ 统一 protectionInfo: ${filledFromArray} 个 token 从 feeData 数组补全, ${addedFromToken} 个 token 内嵌 protectionInfo 写入数组`,
    )
  }
}

/**
 * 为仅有 market.price 的 token 在 historicalPrice 中回填一段 [{ timestamp, price }, ...]（52 周前 + 当前）
 * 便于 getLocalHistoricalPrice / getTokenPriceHighLow 能命中并计算 high/low
 * 返回合并后的 historicalPrice 对象（用于写回 historicalPrice.json）
 */
function backfillHistoricalPriceFromTokens(
  historicalPrice: Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>> | null | undefined,
  tokens: LocalTokenDataSource[]
): Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>> {
  const result: Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>> =
    historicalPrice && typeof historicalPrice === 'object' && !Array.isArray(historicalPrice)
      ? JSON.parse(JSON.stringify(historicalPrice))
      : {}
  const nowSec = getCurrentUnixTimestamp()
  const fiftyTwoWeeksAgo = nowSec - 52 * 7 * 24 * 3600
  let backfilled = 0
  for (const t of tokens) {
    const chainId = t.chainId ?? (t.chain != null ? getChainId(t.chain as Chain) : null)
    const address = t.address?.toLowerCase() ?? ''
    if (chainId == null || !address) {continue}
    const priceVal =
      (t.market?.price?.value != null && typeof t.market.price.value === 'number')
        ? t.market.price.value
        : typeof t.price === 'number'
          ? t.price
          : null
    if (priceVal == null || !isFinite(priceVal) || priceVal <= 0) {continue}
    const cidStr = String(chainId)
    if (!result[cidStr]) {result[cidStr] = {}}
    const existing = result[cidStr][address]
    if (Array.isArray(existing) && existing.length >= 2) {continue}
    const points: Array<HistoricalPriceDataPointStructure> = [
      { timestamp: fiftyTwoWeeksAgo, price: priceVal, currency: Currency.Usd },
      { timestamp: nowSec, price: priceVal, currency: Currency.Usd },
    ]
    result[cidStr][address] = points
    backfilled++
  }
  if (backfilled > 0) {
    console.log(`  ✓ 从 tokens 回填 historicalPrice: ${backfilled} 个 token 已写入 2 个价格点（52 周前 + 当前）`)
  }
  return result
}

/** 默认按日插点（秒），比按周更密，利于 K 线最小点数 */
const DEFAULT_HISTORICAL_PRICE_DENSIFY_STEP_SEC = 24 * 3600
const DEFAULT_HISTORICAL_PRICE_DENSIFY_MAX_INTERMEDIATE = 400
/** 步长下限，避免误配成过小导致巨量点 */
const MIN_HISTORICAL_PRICE_DENSIFY_STEP_SEC = 3600

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw == null || raw === '') {return fallback}
  const n = parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function getHistoricalPriceDensifyStepSec(): number {
  const v = parsePositiveIntEnv(
    'CONSOLIDATE_HISTORICAL_PRICE_DENSIFY_STEP_SEC',
    DEFAULT_HISTORICAL_PRICE_DENSIFY_STEP_SEC,
  )
  return Math.max(MIN_HISTORICAL_PRICE_DENSIFY_STEP_SEC, v)
}

function getHistoricalPriceDensifyMaxIntermediate(): number {
  return parsePositiveIntEnv(
    'CONSOLIDATE_HISTORICAL_PRICE_DENSIFY_MAX_POINTS',
    DEFAULT_HISTORICAL_PRICE_DENSIFY_MAX_INTERMEDIATE,
  )
}

function shouldDensifyHistoricalPriceStubs(): boolean {
  if (
    process.env.CONSOLIDATE_SKIP_DENSIFY_HISTORICAL_PRICE_STUBS === '1' ||
    process.env.CONSOLIDATE_SKIP_DENSIFY_HISTORICAL_PRICE_STUBS === 'true'
  ) {
    return false
  }
  if (
    process.env.CONSOLIDATE_DENSIFY_HISTORICAL_PRICE_STUBS === '0' ||
    process.env.CONSOLIDATE_DENSIFY_HISTORICAL_PRICE_STUBS === 'false'
  ) {
    return false
  }
  return true
}

function shouldWriteEnrichedLocalTokens(): boolean {
  if (
    process.env.CONSOLIDATE_SKIP_WRITE_ENRICHED_LOCAL_TOKENS === '1' ||
    process.env.CONSOLIDATE_SKIP_WRITE_ENRICHED_LOCAL_TOKENS === 'true'
  ) {
    return false
  }
  if (
    process.env.CONSOLIDATE_WRITE_ENRICHED_LOCAL_TOKENS === '0' ||
    process.env.CONSOLIDATE_WRITE_ENRICHED_LOCAL_TOKENS === 'false'
  ) {
    return false
  }
  return true
}

/**
 * 对 historical.price 中长度恰好为 2 的序列，在首尾之间插入与终点价相同的中间点（flat stub）。
 * 先按 stepSec 步进；若中间点数超过 maxIntermediate，则在区间内均匀重采样。
 * @returns 被改写的序列条数
 */
function densifyTwoPointHistoricalPriceStubs(
  historicalPrice: Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>>,
  stepSec: number,
  maxIntermediate: number,
): number {
  let seriesCount = 0
  for (const byAddr of Object.values(historicalPrice)) {
    if (!byAddr || typeof byAddr !== 'object') {continue}
    for (const [addrKey, seriesRaw] of Object.entries(byAddr)) {
      if (!Array.isArray(seriesRaw) || seriesRaw.length !== 2) {continue}
      const sorted = [...seriesRaw].sort((x, y) => x.timestamp - y.timestamp)
      const p0 = sorted[0]
      const p1 = sorted[1]
      if (!p0 || !p1 || p0.timestamp >= p1.timestamp) {continue}
      const price =
        typeof p1.price === 'number' && Number.isFinite(p1.price) && p1.price > 0
          ? p1.price
          : typeof p0.price === 'number' && Number.isFinite(p0.price) && p0.price > 0
            ? p0.price
            : NaN
      if (!Number.isFinite(price) || price <= 0) {continue}
      const currency = p1.currency ?? p0.currency ?? Currency.Usd
      const span = p1.timestamp - p0.timestamp
      let inserted: HistoricalPriceDataPointStructure[] = []
      for (let t = p0.timestamp + stepSec; t < p1.timestamp; t += stepSec) {
        inserted.push({ timestamp: Math.floor(t), price, currency })
      }
      if (inserted.length > maxIntermediate) {
        const n = maxIntermediate
        const stepUniform = span / (n + 1)
        inserted = []
        for (let i = 1; i <= n; i++) {
          inserted.push({
            timestamp: Math.floor(p0.timestamp + i * stepUniform),
            price,
            currency,
          })
        }
      }
      if (inserted.length === 0) {continue}
      byAddr[addrKey] = [p0, ...inserted, p1]
      seriesCount++
    }
  }
  return seriesCount
}


/**
 * 验证并清理 Rewards 数据
 * 确保每个 rewards entry 都有必需的字段 id 和 boostedApr
 */
function validateAndCleanRewards(
  rewards: Record<string, Record<string, RewardsCampaignData>>
): Record<string, Record<string, RewardsCampaignData>> {
  const cleanedRewards: Record<string, Record<string, RewardsCampaignData>> = {}

  for (const [ownerAddress, ownerRewards] of Object.entries(rewards)) {
    cleanedRewards[ownerAddress] = {}

    for (const [tokenAddress, reward] of Object.entries(ownerRewards)) {
      if (!reward || typeof reward !== 'object') {
        continue
      }

      // 确保有必需的字段，只包含 GraphQL RewardsCampaign 类型中定义的字段
      const cleanedReward: RewardsCampaignData = {
        // 必需字段：id - 如果没有则生成一个
        id: reward.id || `${ownerAddress}_${tokenAddress}`,
        // 必需字段：boostedApr - 从 apr 转换，如果没有则使用 0
        boostedApr:
          typeof reward.boostedApr === 'number'
            ? reward.boostedApr
            : typeof reward.apr === 'number'
              ? reward.apr
              : typeof reward.apr === 'string'
                ? parseFloat(reward.apr) || 0
                : 0,
        // 可选字段（仅包含 GraphQL schema 中定义的字段）
        startTimestamp:
          typeof reward.startTimestamp === 'number' ? reward.startTimestamp : undefined,
        endTimestamp: typeof reward.endTimestamp === 'number' ? reward.endTimestamp : undefined,
        totalRewardAllocation:
          typeof reward.totalRewardAllocation === 'string'
            ? reward.totalRewardAllocation
            : typeof reward.totalRewardAllocation === 'number'
              ? String(reward.totalRewardAllocation)
              : undefined,
        distributedRewards:
          typeof reward.distributedRewards === 'string'
            ? reward.distributedRewards
            : typeof reward.distributedRewards === 'number'
              ? String(reward.distributedRewards)
              : undefined,
      }

      cleanedRewards[ownerAddress][tokenAddress] = cleanedReward
    }
  }

  return cleanedRewards
}

/**
 * 类型守卫：检查是否为活动数据数组
 */
function isActivityDataSourceArray(data: unknown): data is ActivityDataSource[] {
  return (
    Array.isArray(data) &&
    (data.length === 0 ||
      (typeof data[0] === 'object' &&
        data[0] !== null &&
        ('id' in data[0] || 'userId' in data[0] || 'type' in data[0])))
  )
}

/** 官方 tokenlist.schema.json：address 支持 EVM (0x+40 hex) 与 Solana (Base58 32-44 字符) */
const TOKEN_ADDRESS_PATTERN = /^(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/
/** 官方 schema：name 允许空字符串或匹配 ^[ \S+]+$，maxLength 60 */
function isValidTokenName(s: string): boolean {
  if (s.length === 0) {return true}
  if (s.length > 60) {return false}
  return /^[ \S+]+$/.test(s)
}
/** 官方 schema：symbol 允许空字符串或匹配 ^\S+$，maxLength 20 */
function isValidTokenSymbol(s: string): boolean {
  if (s.length === 0) {return true}
  if (s.length > 20) {return false}
  return /\S+/.test(s) && /^\S+$/.test(s)
}

/**
 * 类型守卫：检查是否为 TokenList 数据结构
 * 符合 tokenlist.schema.json 的要求
 */
function isTokenListDataSource(data: unknown): data is TokenListDataSource {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false
  }

  const obj = data as Record<string, unknown>

  // 必需字段：name, timestamp, version, tokens
  if (
    typeof obj.name !== 'string' ||
    obj.name.length === 0 ||
    obj.name.length > 30 ||
    !/^[\w ]+$/.test(obj.name)
  ) {
    return false
  }

  if (typeof obj.timestamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(obj.timestamp)) {
    return false
  }

  if (!obj.version || typeof obj.version !== 'object' || Array.isArray(obj.version)) {
    return false
  }
  const version = obj.version as Record<string, unknown>
  if (
    typeof version.major !== 'number' ||
    typeof version.minor !== 'number' ||
    typeof version.patch !== 'number' ||
    version.major < 0 ||
    version.minor < 0 ||
    version.patch < 0
  ) {
    return false
  }

  if (!Array.isArray(obj.tokens) || obj.tokens.length === 0 || obj.tokens.length > 10000) {
    return false
  }

  return true
}

/**
 * 验证并清理 TokenList 数据，确保完全符合 tokenlist.schema.json
 */
function validateAndCleanTokenList(tokenlist: TokenListDataSource): TokenListDataSource | null {
  // 验证必需字段
  if (!tokenlist.name || typeof tokenlist.name !== 'string') {
    return null
  }
  if (tokenlist.name.length < 1 || tokenlist.name.length > 30 || !/^[\w ]+$/.test(tokenlist.name)) {
    return null
  }

  if (!tokenlist.timestamp || typeof tokenlist.timestamp !== 'string') {
    return null
  }
  // 验证 ISO 8601 格式
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(tokenlist.timestamp)) {
    return null
  }

  if (!tokenlist.version || typeof tokenlist.version !== 'object') {
    return null
  }
  const version = tokenlist.version
  if (
    typeof version.major !== 'number' ||
    typeof version.minor !== 'number' ||
    typeof version.patch !== 'number' ||
    version.major < 0 ||
    version.minor < 0 ||
    version.patch < 0
  ) {
    return null
  }

  if (!Array.isArray(tokenlist.tokens) || tokenlist.tokens.length === 0 || tokenlist.tokens.length > 10000) {
    return null
  }

  // 验证和清理每个 token
  const validatedTokens = tokenlist.tokens
    .map((token) => validateAndCleanTokenListToken(token))
    .filter((token): token is NonNullable<typeof token> => token !== null)

  if (validatedTokens.length === 0) {
    return null
  }

  // 验证可选字段
  const cleaned: TokenListDataSource = {
    name: tokenlist.name,
    timestamp: tokenlist.timestamp,
    version: {
      major: Math.floor(version.major),
      minor: Math.floor(version.minor),
      patch: Math.floor(version.patch),
    },
    tokens: validatedTokens,
  }

  // 可选字段：tags
  if (tokenlist.tags && typeof tokenlist.tags === 'object' && !Array.isArray(tokenlist.tags)) {
    const tags: Record<string, { name: string; description: string }> = {}
    for (const [key, value] of Object.entries(tokenlist.tags)) {
      if (
        typeof key === 'string' &&
        key.length >= 1 &&
        key.length <= 10 &&
        /^[\w]+$/.test(key) &&
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof (value as { name?: unknown }).name === 'string' &&
        typeof (value as { description?: unknown }).description === 'string'
      ) {
        const tagValue = value as { name: string; description: string }
        if (
          tagValue.name.length >= 1 &&
          tagValue.name.length <= 20 &&
          /^[ \w]+$/.test(tagValue.name) &&
          tagValue.description.length >= 1 &&
          tagValue.description.length <= 200 &&
          /^[ \w.,:]+$/.test(tagValue.description)
        ) {
          tags[key] = { name: tagValue.name, description: tagValue.description }
        }
      }
    }
    if (Object.keys(tags).length > 0 && Object.keys(tags).length <= 20) {
      cleaned.tags = tags
    }
  }

  // 可选字段：logoURI
  if (tokenlist.logoURI && typeof tokenlist.logoURI === 'string') {
    // 验证 URI 格式（简单检查）
    if (tokenlist.logoURI.length > 0) {
      cleaned.logoURI = tokenlist.logoURI
    }
  }

  // 可选字段：keywords
  if (Array.isArray(tokenlist.keywords) && tokenlist.keywords.length > 0 && tokenlist.keywords.length <= 20) {
    const keywords = tokenlist.keywords
      .filter(
        (kw) =>
          typeof kw === 'string' &&
          kw.length >= 1 &&
          kw.length <= 20 &&
          /^[\w ]+$/.test(kw)
      )
      .slice(0, 20)
    if (keywords.length > 0) {
      cleaned.keywords = [...new Set(keywords)] // 确保唯一性
    }
  }

  // 可选字段：tokenMap（官方 schema，key 为 chainId_tokenAddress）
  if (
    tokenlist.tokenMap &&
    typeof tokenlist.tokenMap === 'object' &&
    !Array.isArray(tokenlist.tokenMap) &&
    Object.keys(tokenlist.tokenMap).length >= 1 &&
    Object.keys(tokenlist.tokenMap).length <= 10000
  ) {
    const tokenMap: Record<string, TokenListToken> = {}
    for (const [key, value] of Object.entries(tokenlist.tokenMap)) {
      if (typeof key !== 'string') {continue}
      const validated = validateAndCleanTokenListToken(value)
      if (validated) {tokenMap[key] = validated}
    }
    if (Object.keys(tokenMap).length > 0) {
      cleaned.tokenMap = tokenMap
    }
  }

  return cleaned
}

/**
 * 验证并清理 TokenList 中的单个 Token
 * 符合 tokenlist.schema.json 的 TokenInfo 定义
 */
function validateAndCleanTokenListToken(token: unknown): TokenListToken | null {
  if (!token || typeof token !== 'object' || Array.isArray(token)) {
    return null
  }

  const t = token as Record<string, unknown>

  // 必需字段验证
  if (typeof t.chainId !== 'number' || t.chainId < 1 || !isFinite(t.chainId)) {
    return null
  }

  if (typeof t.address !== 'string' || !TOKEN_ADDRESS_PATTERN.test(t.address)) {
    return null
  }

  if (typeof t.decimals !== 'number' || t.decimals < 0 || t.decimals > 255 || !isFinite(t.decimals)) {
    return null
  }

  if (typeof t.name !== 'string' || !isValidTokenName(t.name)) {
    return null
  }

  if (typeof t.symbol !== 'string' || !isValidTokenSymbol(t.symbol)) {
    return null
  }

  const cleaned: TokenListToken = {
    chainId: Math.floor(t.chainId),
    address: t.address,
    decimals: Math.floor(t.decimals),
    name: t.name,
    symbol: t.symbol,
  }

  // 可选字段：logoURI
  if (t.logoURI && typeof t.logoURI === 'string' && t.logoURI.length > 0) {
    cleaned.logoURI = t.logoURI
  }

  // 可选字段：tags
  if (Array.isArray(t.tags) && t.tags.length > 0 && t.tags.length <= 10) {
    const tags = t.tags
      .filter(
        (tag) =>
          typeof tag === 'string' &&
          tag.length >= 1 &&
          tag.length <= 10 &&
          /^[\w]+$/.test(tag)
      )
      .slice(0, 10)
    if (tags.length > 0) {
      cleaned.tags = tags
    }
  }

  // 可选字段：extensions
  if (t.extensions && typeof t.extensions === 'object' && !Array.isArray(t.extensions)) {
    const extensions = t.extensions as Record<string, unknown>
    const cleanedExtensions: ExtensionMap = {}
    let extensionCount = 0
    for (const [key, value] of Object.entries(extensions)) {
      if (
        extensionCount < 10 &&
        typeof key === 'string' &&
        key.length >= 1 &&
        key.length <= 40 &&
        /^[\w]+$/.test(key)
      ) {
        // 验证扩展值类型（string, boolean, number, null, 或嵌套对象）
        // ExtensionValue 可以是 ExtensionPrimitiveValue 或 ExtensionMap
        if (
          typeof value === 'string' ||
          typeof value === 'boolean' ||
          typeof value === 'number' ||
          value === null ||
          (typeof value === 'object' && !Array.isArray(value))
        ) {
          cleanedExtensions[key] = value as ExtensionValue
          extensionCount++
        }
      }
    }
    if (Object.keys(cleanedExtensions).length > 0) {
      cleaned.extensions = cleanedExtensions
    }
  }

  return cleaned
}

/**
 * 加载并验证 JSON 文件
 */
function loadJsonFile<T>(filePath: string, validator?: (data: unknown) => data is T): T | null {
  try {
    if (!fs.existsSync(filePath)) {
      console.log(`⚠ 文件不存在: ${path.relative(process.cwd(), filePath)}`)
      return null
    }

    const fileContent = fs.readFileSync(filePath, 'utf-8')
    const data = JSON.parse(fileContent) as unknown

    if (validator && !validator(data)) {
      console.warn(`⚠ 文件格式验证失败: ${path.relative(process.cwd(), filePath)}`)
      return null
    }

    return data as T
  } catch (error) {
    console.error(`✗ 加载文件失败 ${path.relative(process.cwd(), filePath)}:`, error instanceof Error ? error.message : String(error))
    return null
  }
}

/**
 * 数据源文件路径配置
 * 所有 12 个数据源文件路径集中管理，便于维护和扩展
 *
 * ✅ 导出供其他脚本使用（如 generateLocalFeeData.js）
 * 确保所有脚本使用统一的文件路径定义
 */
export const DATA_SOURCE_FILES = {
  tokens: path.join(WEB_DATA_DIR, 'localTokens.json'),
  pools: path.join(WEB_DATA_DIR, 'localPools.json'),
  portfolios: path.join(WEB_DATA_DIR, 'localPortfolios.json'),
  nfts: path.join(WEB_DATA_DIR, 'localNfts.json'),
  transactions: path.join(WEB_DATA_DIR, 'localTransactions.json'),
  feeData: path.join(WEB_DATA_DIR, 'localFeeData.json'),
  activities: path.join(WEB_DATA_DIR, 'localActivities.json'),
  tokenlist: path.join(WEB_DATA_DIR, 'tokenlist.json'),
  stablecoins: path.join(WEB_DATA_DIR, 'stablecoins.json'),
  historicalPrice: path.join(WEB_DATA_DIR, 'historicalPrice.json'),
  historicalTVL: path.join(WEB_DATA_DIR, 'historicalTVL.json'),
  historicalVolume: path.join(WEB_DATA_DIR, 'historicalVolume.json'),
  historicalPoolVolume: path.join(WEB_DATA_DIR, 'historicalPoolVolume.json'),
  historicalProtocolStats: path.join(WEB_DATA_DIR, 'historicalProtocolStats.json'),
  // 补充数据源（由对应 generate 脚本生成）
  v2EthereumSubgraphData: path.join(WEB_DATA_DIR, 'v2-ethereum-subgraph-data.json'),
  volumeMainnetSubgraphData: path.join(WEB_DATA_DIR, 'volume-mainnet-subgraph-data.json'),
  crvusdMainnetSubgraphData: path.join(WEB_DATA_DIR, 'crvusd-mainnet-subgraph-data.json'),
} as const

/**
 * 是否把 pools 写入 unifiedDataSource.json。
 * 默认 true；排除：`UNIFIED_DATA_SOURCE_EXCLUDE_POOLS=1` / `INCLUDE_POOLS=0` / `UNIFIED_DATA_SOURCE_INCLUDE_POOLS=0|false`
 */
function includePoolsInUnifiedDataSource(): boolean {
  if (
    process.env.UNIFIED_DATA_SOURCE_EXCLUDE_POOLS === '1' ||
    process.env.UNIFIED_DATA_SOURCE_EXCLUDE_POOLS === 'true'
  ) {
    return false
  }
  if (process.env.INCLUDE_POOLS === '0' || process.env.INCLUDE_POOLS === 'false') {
    return false
  }
  if (
    process.env.UNIFIED_DATA_SOURCE_INCLUDE_POOLS === '0' ||
    process.env.UNIFIED_DATA_SOURCE_INCLUDE_POOLS === 'false'
  ) {
    return false
  }
  return true
}

function loadExistingPoolIdToAddressFromUnifiedFile(): Record<string, Record<string, string>> | undefined {
  if (!fs.existsSync(OUTPUT_FILE)) {
    return undefined
  }
  try {
    const raw = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf-8')) as {
      poolIdToAddress?: Record<string, Record<string, string>>
    }
    if (raw.poolIdToAddress && typeof raw.poolIdToAddress === 'object') {
      return raw.poolIdToAddress
    }
  } catch {
    // ignore corrupt prior file
  }
  return undefined
}

/**
 * 加载现有数据源文件
 *
 * ✅ 优化：使用配置对象管理文件路径，代码更清晰易维护
 */
function loadExistingDataSources(): Partial<UnifiedDataSourceStructure> {
  // ✅ 初始化 data 对象，只包含必需字段的默认值
  // 注意：
  // - tokens, pools, portfolios 是必需字段（非可选），必须初始化
  // - 可选字段（nfts, transactions, feeData, rewards, activities, tokenlist, historical）
  //   保持为 undefined，只有在加载到数据时才会设置
  // - metadata 不在本函数中处理，在主函数 consolidateDataSource() 中创建
  const data: Partial<UnifiedDataSourceStructure> = {
    tokens: [],
    pools: [],
    portfolios: [],
  }

  // 加载 Tokens
  console.log('📂 加载 Tokens...')
  const tokensData = loadJsonFile<LocalTokenDataSource[]>(DATA_SOURCE_FILES.tokens, isLocalTokenDataSourceArray)
  if (tokensData) {
    data.tokens = tokensData
    console.log(`  ✓ 加载 ${data.tokens.length} 个 tokens`)
  } else {
    console.log('  ⚠ 未找到有效的 tokens 数据')
  }

  // 加载 Pools（始终读入内存，供 V4 补全与校验；是否写入 unified 由 includePoolsInUnifiedDataSource() 决定）
  console.log('📂 加载 Pools...')
  const poolsData = loadJsonFile<LocalPoolDataSource[]>(DATA_SOURCE_FILES.pools, isLocalPoolDataSourceArray)
  if (poolsData) {
    data.pools = poolsData
    console.log(`  ✓ 加载 ${data.pools.length} 个 pools（localPools.json）`)
  } else {
    console.log('  ⚠ 未找到有效的 pools 数据')
  }

  // 加载 Portfolios
  console.log('📂 加载 Portfolios...')
  const portfoliosData = loadJsonFile<LocalPortfolioDataSource[]>(
    DATA_SOURCE_FILES.portfolios,
    isLocalPortfolioDataSourceArray
  )
  if (portfoliosData) {
    data.portfolios = portfoliosData
    console.log(`  ✓ 加载 ${data.portfolios.length} 个 portfolios`)
  } else {
    console.log('  ⚠ 未找到有效的 portfolios 数据')
  }

  // 加载 NFTs
  console.log('📂 加载 NFTs...')
  // ✅ 支持两种格式：包装格式 { data: [...] } 或直接数组格式 [...]
  const nftsData = loadJsonFile<{ data: NFTAssetDataSourceStructure[] } | NFTAssetDataSourceStructure[]>(
    DATA_SOURCE_FILES.nfts,
    isNFTData
  )
  if (nftsData) {
    if (isWrappedNftData(nftsData)) {
      data.nfts = nftsData.data
    } else if (isNFTAssetDataSourceArray(nftsData)) {
      data.nfts = nftsData
    }
    if (data.nfts) {
      console.log(`  ✓ 加载 ${data.nfts.length} 个 NFTs`)
    }
  } else {
    console.log('  ⚠ 未找到有效的 NFTs 数据')
  }

  // 加载历史数据
  console.log('📂 加载历史数据...')
  const historical: UnifiedDataSourceStructure['historical'] = {}

  const historicalTVLData = loadJsonFile<Record<string, Record<string, Array<HistoricalTVLDataPointStructure>>>>(
    DATA_SOURCE_FILES.historicalTVL,
    isHistoricalTVLData
  )
  if (historicalTVLData) {
    historical.tvl = historicalTVLData
    console.log('  ✓ 加载历史 TVL 数据')
  }

  const historicalPriceData = loadJsonFile<Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>>>(
    DATA_SOURCE_FILES.historicalPrice,
    isHistoricalPriceData
  )
  if (historicalPriceData) {
    historical.price = historicalPriceData
    console.log('  ✓ 加载历史价格数据')
  }

  // ✅ 添加历史交易量数据加载
  const historicalVolumeData = loadJsonFile<Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>>(
    DATA_SOURCE_FILES.historicalVolume,
    isHistoricalVolumeData
  )
  if (historicalVolumeData) {
    historical.volume = historicalVolumeData
    console.log('  ✓ 加载历史交易量数据')
  }

  const historicalPoolVolumeData = loadJsonFile<Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>>(
    DATA_SOURCE_FILES.historicalPoolVolume,
    isHistoricalVolumeData,
  )
  if (historicalPoolVolumeData) {
    (historical as Record<string, unknown>).poolVolume = historicalPoolVolumeData
    const poolSeries = Object.values(historicalPoolVolumeData).reduce(
      (sum, byAddr) => sum + Object.keys(byAddr).length,
      0,
    )
    console.log(`  ✓ 加载池级历史交易量数据: ${poolSeries} 个池序列`)
  }

  const historicalProtocolStatsData = loadJsonFile<Record<string, Array<HistoricalProtocolStatsDataPointStructure>>>(
    DATA_SOURCE_FILES.historicalProtocolStats,
    isHistoricalProtocolStatsData
  )
  if (historicalProtocolStatsData) {
    // 验证和清理历史协议统计数据，确保符合 schema
    const validatedProtocolStats: Record<string, Array<HistoricalProtocolStatsDataPointStructure>> = {}
    for (const [chainId, dataPoints] of Object.entries(historicalProtocolStatsData)) {
      const validatedPoints = dataPoints
        .map((point) => validateAndCleanProtocolStatsDataPoint(point))
        .filter((point): point is HistoricalProtocolStatsDataPointStructure => point !== null)
      if (validatedPoints.length > 0) {
        validatedProtocolStats[chainId] = validatedPoints
      }
    }
    historical.protocolStats = validatedProtocolStats
    const totalPoints = Object.values(validatedProtocolStats).reduce((sum, arr) => sum + arr.length, 0)
    console.log(`  ✓ 加载并验证历史协议统计数据: ${totalPoints} 个数据点`)
  }

  if (Object.keys(historical).length > 0) {
    data.historical = historical
  }

  // 加载 Transactions
  console.log('📂 加载 Transactions...')
  const transactionsData = loadJsonFile<LocalTransactionDataSource[]>(
    DATA_SOURCE_FILES.transactions,
    isLocalTransactionDataSourceArray
  )
  if (transactionsData) {
    data.transactions = transactionsData
    console.log(`  ✓ 加载 ${data.transactions.length} 个 transactions`)
  } else {
    console.log('  ⚠ 未找到有效的 transactions 数据')
  }

  // 加载 FeeData
  console.log('📂 加载 FeeData...')
  const feeDataData = loadJsonFile<LocalFeeDataSource[]>(DATA_SOURCE_FILES.feeData, isLocalFeeDataSourceArray)
  if (feeDataData) {
    data.feeData = feeDataData
    console.log(`  ✓ 加载 ${data.feeData?.length ?? 0} 个 fee data entries`)
  } else {
    console.log('  ⚠ 未找到有效的 fee data 数据')
  }

  // 加载 Activities
  console.log('📂 加载 Activities...')
  const activitiesData = loadJsonFile<ActivityDataSource[]>(
    DATA_SOURCE_FILES.activities,
    isActivityDataSourceArray
  )
  if (activitiesData) {
    data.activities = activitiesData
    console.log(`  ✓ 加载 ${data.activities.length} 个 activities`)
  } else {
    console.log('  ⚠ 未找到有效的 activities 数据')
  }

  // 加载 TokenList
  console.log('📂 加载 TokenList...')
  const tokenlistData = loadJsonFile<TokenListDataSource>(DATA_SOURCE_FILES.tokenlist, isTokenListDataSource)
  if (tokenlistData) {
    // 验证和清理 tokenlist 数据，确保完全符合 tokenlist.schema.json
    const validatedTokenList = validateAndCleanTokenList(tokenlistData)
    if (validatedTokenList) {
      data.tokenlist = validatedTokenList
      console.log(`  ✓ 加载并验证 tokenlist: ${validatedTokenList.name} (${validatedTokenList.tokens.length} tokens)`)
      if (validatedTokenList.tokens.length < tokenlistData.tokens.length) {
        console.log(
          `  ⚠ 过滤了 ${tokenlistData.tokens.length - validatedTokenList.tokens.length} 个无效的 token 条目`
        )
      }
    } else {
      console.log('  ⚠ TokenList 数据验证失败')
    }
  } else {
    console.log('  ⚠ 未找到有效的 tokenlist 数据')
  }

  // 加载 Stablecoins（稳定币数据源）
  console.log('📂 加载 Stablecoins...')
  // ✅ 支持两种格式：
  // 1. StablecoinsDataSource 格式（包含 metadata 和 stablecoinsByChain）
  // 2. 直接数组格式 LocalTokenDataSource[]（仅包含 tokens）
  const stablecoinsData = loadJsonFile<StablecoinsDataSource | LocalTokenDataSource[]>(
    DATA_SOURCE_FILES.stablecoins,
    (data): data is StablecoinsDataSource | LocalTokenDataSource[] => {
      if (Array.isArray(data)) {
        return data.every((item) => isLocalTokenDataSource(item))
      }
      if (typeof data === 'object' && data !== null) {
        const stablecoins = data as StablecoinsDataSource
        return (
          Array.isArray(stablecoins.tokens) &&
          stablecoins.tokens.every((item) => isLocalTokenDataSource(item))
        )
      }
      return false
    }
  )
  if (stablecoinsData) {
    if (Array.isArray(stablecoinsData)) {
      // 直接数组格式，合并到 tokens 中（稳定币会被去重）
      const existingTokenMap = new Map<string, LocalTokenDataSource>()
      // 先添加现有 tokens
      if (data.tokens) {
        for (const token of data.tokens) {
          const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
          existingTokenMap.set(key, token)
        }
      }
      // 然后添加稳定币（稳定币优先级更高，会覆盖现有 tokens）
      for (const stablecoin of stablecoinsData) {
        const key = `${stablecoin.chainId}:${stablecoin.address?.toLowerCase() || ''}`
        existingTokenMap.set(key, stablecoin)
      }
      data.tokens = Array.from(existingTokenMap.values())
      console.log(`  ✓ 加载 ${stablecoinsData.length} 个稳定币，合并后 tokens 总数: ${data.tokens.length}`)
    } else {
      // StablecoinsDataSource 格式
      data.stablecoins = stablecoinsData
      // 同时合并稳定币 tokens 到主 tokens 数组（去重）
      if (stablecoinsData.tokens && stablecoinsData.tokens.length > 0) {
        const existingTokenMap = new Map<string, LocalTokenDataSource>()
        // 先添加现有 tokens
        if (data.tokens) {
          for (const token of data.tokens) {
            const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
            existingTokenMap.set(key, token)
          }
        }
        // 然后添加稳定币（稳定币优先级更高）
        for (const stablecoin of stablecoinsData.tokens) {
          const key = `${stablecoin.chainId}:${stablecoin.address?.toLowerCase() || ''}`
          existingTokenMap.set(key, stablecoin)
        }
        data.tokens = Array.from(existingTokenMap.values())
        console.log(
          `  ✓ 加载稳定币数据源: ${stablecoinsData.tokens.length} 个稳定币，合并后 tokens 总数: ${data.tokens.length}`
        )
        if (stablecoinsData.metadata) {
          console.log(`    - 版本: ${stablecoinsData.metadata.version || 'N/A'}`)
          console.log(`    - 更新时间: ${stablecoinsData.metadata.updatedAt || 'N/A'}`)
        }
        if (stablecoinsData.stablecoinsByChain) {
          const chainCount = Object.keys(stablecoinsData.stablecoinsByChain).length
          console.log(`    - 覆盖链数: ${chainCount}`)
        }
      }
    }
  } else {
    console.log('  ⚠ 未找到有效的 stablecoins 数据')
  }

  // 加载补充数据源（v2-ethereum、volume-mainnet）
  const isSupplementalObject = (d: unknown): d is Record<string, unknown> =>
    typeof d === 'object' && d !== null && !Array.isArray(d)

  console.log('📂 加载 V2 Ethereum 子图数据...')
  const v2EthereumData = loadJsonFile<Record<string, unknown>>(
    DATA_SOURCE_FILES.v2EthereumSubgraphData,
    isSupplementalObject
  )
  if (v2EthereumData) {
    data.v2EthereumSubgraphData = v2EthereumData
    const keys = Object.keys(v2EthereumData).filter((k) => !k.startsWith('_'))
    console.log(`  ✓ 加载 v2-ethereum-subgraph-data (${keys.join(', ')})`)
  } else {
    console.log('  ⚠ 未找到 v2-ethereum-subgraph-data.json')
  }

  console.log('📂 加载 Volume Mainnet 子图数据...')
  const volumeMainnetData = loadJsonFile<Record<string, unknown>>(
    DATA_SOURCE_FILES.volumeMainnetSubgraphData,
    isSupplementalObject
  )
  if (volumeMainnetData) {
    data.volumeMainnetSubgraphData = volumeMainnetData
    const keys = Object.keys(volumeMainnetData).filter((k) => !k.startsWith('_'))
    console.log(`  ✓ 加载 volume-mainnet-subgraph-data (${keys.join(', ')})`)
  } else {
    console.log('  ⚠ 未找到 volume-mainnet-subgraph-data.json')
  }

  console.log('📂 加载 crvUSD Mainnet 子图数据...')
  const crvusdMainnetData = loadJsonFile<Record<string, unknown>>(
    DATA_SOURCE_FILES.crvusdMainnetSubgraphData,
    isSupplementalObject
  )
  if (crvusdMainnetData) {
    data.crvusdMainnetSubgraphData = crvusdMainnetData
    const crvusdKeys = Object.keys(crvusdMainnetData).filter((k) => !k.startsWith('_'))
    console.log(`  ✓ 加载 crvusd-mainnet-subgraph-data (${crvusdKeys.join(', ')})`)
  } else {
    console.log('  ⚠ 未找到 crvusd-mainnet-subgraph-data.json')
  }

  return data
}

/**
 * 检查本地是否有对应的 token logo 文件
 * 文件命名规则: {chainId}_{address}.png 或 {chainId}_{address}.svg
 */
function getLocalLogoPath(chainId: number, address: string): string | null {
  try {
    const localAddress = address.toLowerCase()
    const logoFileNamePng = `${chainId}_${localAddress}.png`
    const logoFileNameSvg = `${chainId}_${localAddress}.svg`
    const logoFilePathPng = path.join(TOKEN_LOGOS_DIR, logoFileNamePng)
    const logoFilePathSvg = path.join(TOKEN_LOGOS_DIR, logoFileNameSvg)

    // 优先使用 PNG，如果没有则使用 SVG
    // 返回完整的 URI 而不是相对路径
    if (fs.existsSync(logoFilePathPng)) {
      return `${BASE_URL}/web/token-logos/${logoFileNamePng}`
    }

    if (fs.existsSync(logoFilePathSvg)) {
      return `${BASE_URL}/web/token-logos/${logoFileNameSvg}`
    }

    return null
  } catch (error) {
    return null
  }
}

/**
 * 将外部图片 URL 替换为本地路径（如果存在）
 * 优先使用本地文件，如果不存在则保留原始 URL
 * 返回完整的 URI（不是相对路径）
 */
function normalizeLogoURI(logoURI: string | null | undefined, chainId: number, address: string): string | null | undefined {
  if (!logoURI) {
    return logoURI
  }

  // 如果已经是完整的 URI（http://, https://, ipfs://, data:），直接返回
  if (logoURI.startsWith('http://') || logoURI.startsWith('https://') || logoURI.startsWith('ipfs://') || logoURI.startsWith('data:')) {
    return logoURI
  }

  // 如果是相对路径（以 / 开头），转换为完整的 URI
  if (logoURI.startsWith('/')) {
    // 移除开头的 /，然后拼接基础 URL
    const pathWithoutLeadingSlash = logoURI.slice(1)
    return `${BASE_URL}/${pathWithoutLeadingSlash}`
  }

  // 检查本地是否有对应的图片文件
  const localLogoPath = getLocalLogoPath(chainId, address)
  if (localLogoPath) {
    return localLogoPath
  }

  // 如果本地没有，返回原始 URL（前端会通过 image-proxy 代理）
  return logoURI
}

function envIsTruthy(name: string): boolean {
  const v = process.env[name]
  return v === '1' || v === 'true'
}

const TOKEN_REJECT_HINTS: Record<string, string> = {
  missing_chainId_and_chain: '缺少 chainId/chain',
  invalid_chainId: 'chainId 无效',
  chainId_not_in_universe: 'chainId 不在前端 Universe（ALL_CHAIN_IDS）',
  invalid_address_format: 'address 与 chain 格式不匹配（EVM 0x+40hex / Solana Base58）',
  invalid_decimals: 'decimals 非法',
  invalid_name: 'name 长度或字符不合规',
  invalid_symbol: 'symbol 长度或字符不合规',
}

const tokenValidationRejectStats: Record<string, number> = {}

function resetTokenValidationRejectStats(): void {
  for (const k of Object.keys(tokenValidationRejectStats)) {
    delete tokenValidationRejectStats[k]
  }
}

function formatTokenRejectSummary(): string {
  return Object.entries(tokenValidationRejectStats)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${TOKEN_REJECT_HINTS[k] ?? k}=${n}`)
    .join(', ')
}

/**
 * 与 validateAndCleanToken 前置校验一致，用于统计/日志原因码
 */
function classifyTokenReject(token: LocalTokenDataSource): string | null {
  if (!token.chainId && !token.chain) {
    return 'missing_chainId_and_chain'
  }
  const resolvedChain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
  const chainId = token.chainId || (resolvedChain ? getChainId(resolvedChain) : null)
  if (!chainId || chainId < 1) {
    return 'invalid_chainId'
  }
  if (!isUniverseChainId(chainId)) {
    return 'chainId_not_in_universe'
  }
    if (token.address && typeof token.address === 'string') {
    let chainForAddress: Chain | null = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
    if (!chainForAddress) {
      chainForAddress = getChainFromChainId(chainId)
    }
    if (!isValidAddress(token.address, chainForAddress ?? undefined)) {
      return 'invalid_address_format'
    }
  }
  if (
    typeof token.decimals !== 'number' ||
    token.decimals < 0 ||
    token.decimals > 255 ||
    !isFinite(token.decimals)
  ) {
    return 'invalid_decimals'
  }
  const fieldReject = classifyTokenInfoFieldReject(token.name, token.symbol)
  if (fieldReject) {
    return fieldReject
  }
  return null
}

/**
 * 验证并清理 Token 数据
 * 确保符合 TokenInfo schema（只包含允许的字段，移除额外属性）
 */
function validateAndCleanToken(token: LocalTokenDataSource): LocalTokenDataSource | null {
  const rejectReason = classifyTokenReject(token)
  if (rejectReason) {
    tokenValidationRejectStats[rejectReason] = (tokenValidationRejectStats[rejectReason] || 0) + 1
    if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_TOKENS')) {
      const resolvedChain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
  const chainId = token.chainId || (resolvedChain ? getChainId(resolvedChain) : null)
      const tokenAddress = (token.address || '').toLowerCase()
      const tokenId = token.id || (chainId ? `${chainId}:${tokenAddress}` : tokenAddress || '(no id)')
      // eslint-disable-next-line no-console
      console.warn(`  token 未通过: ${tokenId} — ${TOKEN_REJECT_HINTS[rejectReason] ?? rejectReason}`)
    }
    return null
  }

  const resolvedChain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
  const chainId = token.chainId || (resolvedChain ? getChainId(resolvedChain) : null)!
  // 获取并验证 chain 枚举值，确保符合 schema
  const chain = validateAndNormalizeChain(token.chain, chainId)

  // 生成 token ID（格式: "chainId:address"）
  const tokenAddress =
    chain === Chain.Solana
      ? (token.address || '').trim()
      : (token.address || '').toLowerCase()
  const tokenId = token.id || `${chainId}:${tokenAddress}`
  // classifyTokenReject 已保证下列字段存在且类型正确
  const decimalsNum = token.decimals as number
  const nameStr = token.name as string
  const symbolStr = token.symbol as string

  // 创建清理后的 token，包含所有必需字段
  const cleaned: LocalTokenDataSource = {
    id: tokenId,
    chainId: Math.floor(chainId),
    chain,
    address: tokenAddress,
    decimals: Math.floor(decimalsNum),
    name: nameStr,
    symbol: symbolStr,
  }

  // 可选字段：logoURI（规范化）
  if (token.logoURI || token.project?.logoURI || token.project?.logo?.url) {
    const logoURI = token.logoURI || token.project?.logoURI || token.project?.logo?.url
    if (logoURI && typeof logoURI === 'string') {
      const normalized = normalizeLogoURI(logoURI, chainId, tokenAddress)
      if (normalized) {
        cleaned.logoURI = normalized
      }
    }
  }

  // 可选字段：tags（如果存在且是数组）
  if (Array.isArray(token.tags) && token.tags.length > 0 && token.tags.length <= 10) {
    const tags = token.tags
      .filter(
        (tag) =>
          typeof tag === 'string' &&
          tag.length >= 1 &&
          tag.length <= 10 &&
          /^[\w]+$/.test(tag)
      )
      .slice(0, 10)
    if (tags.length > 0) {
      cleaned.tags = tags
    }
  }

  // 可选字段：extensions（如果存在且是对象）
  if (token.extensions && typeof token.extensions === 'object' && !Array.isArray(token.extensions)) {
    const extensions = token.extensions as ExtensionMap
    const extensionKeys = Object.keys(extensions)
    if (extensionKeys.length > 0 && extensionKeys.length <= 10) {
      // 只保留有效的 extension 键（符合 ExtensionIdentifier 模式）
      const validExtensions: ExtensionMap = {}
      for (const key of extensionKeys) {
        if (typeof key === 'string' && key.length >= 1 && key.length <= 20 && /^[\w-]+$/.test(key)) {
          validExtensions[key] = extensions[key]
        }
      }
      if (Object.keys(validExtensions).length > 0) {
        cleaned.extensions = validExtensions
      }
    }
  }

  // 保留现有的 project 数据（如果存在），并确保 logoUrl 和 logo 字段存在
  // 获取 logo URL（优先级：token.logoURI > project.logoURI > project.logo.url）
  const logoUrl = cleaned.logoURI || token.project?.logoURI || token.project?.logo?.url

  // 确保 project 对象存在，并且有必需的字段
  if (token.project) {
    cleaned.project = {
      ...token.project,
      // 确保 project.id 存在（必需字段）
      id: token.project.id || tokenId,
      // 确保 logoUrl 字段存在（如果 token 有 logoURI）
      logoUrl: logoUrl || token.project.logoUrl || undefined,
      // 确保 logo 对象存在，并且有 id 和 url（必需字段）
      // 如果 project 存在，至少创建一个基本的 logo 对象（即使没有 logoUrl）
      logo: logoUrl ? {
        id: token.project.logo?.id || `${tokenId}:logo`,
        url: logoUrl,
        __typename: GraphQLTypename.Image as const,
      } : (token.project.logo ? {
        // 如果已有 logo 对象，确保它有 id 和 url
        id: token.project.logo.id || `${tokenId}:logo`,
        url: token.project.logo.url || logoUrl || '',
        __typename: token.project.logo.__typename || GraphQLTypename.Image as const,
      } : (logoUrl ? {
        // 如果有 logoUrl 但没有 logo 对象，创建 logo 对象
        id: `${tokenId}:logo`,
        url: logoUrl,
        __typename: GraphQLTypename.Image as const,
      } : {
        // 如果 project 存在但没有 logo，创建一个基本的 logo 对象（使用默认占位符）
        id: `${tokenId}:logo`,
        url: logoUrl || '',
        __typename: GraphQLTypename.Image as const,
      })),
    }
  } else if (logoUrl) {
    // 如果 token 没有 project 但有 logoURI，创建一个基本的 project 对象
    cleaned.project = {
      id: tokenId,
      logoUrl,
      logo: {
        id: `${tokenId}:logo`,
        url: logoUrl,
        __typename: GraphQLTypename.Image as const,
      },
    }
  } else {
    // 如果 token 没有 project 也没有 logoURI，至少创建一个基本的 project 对象（确保 project.id 存在）
    // 同时创建一个基本的 logo 对象（即使没有 logoUrl，也创建空的 logo 对象以满足验证要求）
    cleaned.project = {
      id: tokenId,
      name: token.name || undefined,
      // 创建一个基本的 logo 对象（即使没有 logoUrl）
      logo: {
        id: `${tokenId}:logo`,
        url: '', // 空字符串，表示没有 logo
        __typename: GraphQLTypename.Image as const,
      },
    }
  }

  // 保留现有的 market 数据（如果存在），并确保必需的字段存在
  if (token.market) {
    const priceValue = token.market.price?.value ?? (typeof token.price === 'number' ? token.price : 0)

    const priceId = sanitizeAmountId(token.market.price?.id || `${tokenId}:price`) || `${tokenId}:price`
    const totalValueLockedId = sanitizeAmountId(
      token.market.totalValueLocked?.id || `${tokenId}:totalValueLocked`
    ) || `${tokenId}:totalValueLocked`
    const priceHigh52WId = sanitizeAmountId(
      token.market.priceHigh52W?.id || `${tokenId}:priceHigh52W`
    ) || `${tokenId}:priceHigh52W`
    const priceLow52WId = sanitizeAmountId(
      token.market.priceLow52W?.id || `${tokenId}:priceLow52W`
    ) || `${tokenId}:priceLow52W`

    cleaned.market = {
      ...token.market,
      // 确保 market.id 存在
      id: token.market.id || `${tokenId}:market`,
      // 确保 market.price 有 id 和 value（必需字段）
      price: {
        ...token.market.price,
        id: priceId,
        value: priceValue,
        currency: token.market.price?.currency || Currency.Usd,
        __typename: token.market.price?.__typename || ('Amount' as const),
      },
      // 确保其他 Amount 字段有 id 和 value
      // 如果 totalValueLocked 不存在，创建默认值（确保字段存在）
      totalValueLocked: token.market.totalValueLocked ? {
        ...token.market.totalValueLocked,
        id: totalValueLockedId,
        value: token.market.totalValueLocked.value ?? 0,
        currency: token.market.totalValueLocked.currency || Currency.Usd,
        __typename: token.market.totalValueLocked.__typename || ('Amount' as const),
      } : {
        // 如果不存在，创建默认值（使用 0）
        id: totalValueLockedId,
        value: 0,
        currency: Currency.Usd,
        __typename: 'Amount' as const,
      },
      // 确保 priceHigh52W 有 value（如果存在，value 是必需的）
      // 如果不存在，使用 price 作为默认值（确保字段存在）
      priceHigh52W: token.market.priceHigh52W ? {
        ...token.market.priceHigh52W,
        id: priceHigh52WId,
        value: token.market.priceHigh52W.value ?? priceValue,
        currency: token.market.priceHigh52W.currency || Currency.Usd,
        __typename: token.market.priceHigh52W.__typename || ('Amount' as const),
      } : {
        // 如果不存在，创建默认值（使用 price 作为默认值）
        id: priceHigh52WId,
        value: priceValue,
        currency: Currency.Usd,
        __typename: 'Amount' as const,
      },
      // 确保 priceLow52W 有 value（如果存在，value 是必需的）
      // 如果不存在，使用 price 作为默认值（确保字段存在）
      priceLow52W: token.market.priceLow52W ? {
        ...token.market.priceLow52W,
        id: priceLow52WId,
        value: token.market.priceLow52W.value ?? priceValue,
        currency: token.market.priceLow52W.currency || Currency.Usd,
        __typename: token.market.priceLow52W.__typename || ('Amount' as const),
      } : {
        // 如果不存在，创建默认值（使用 price 作为默认值）
        id: priceLow52WId,
        value: priceValue,
        currency: Currency.Usd,
        __typename: 'Amount' as const,
      },
      __typename: token.market.__typename || GraphQLTypename.TokenMarket as const,
    }
  } else if (typeof token.price === 'number') {
    // 如果只有 price 字段，创建基本的 market 对象
    const priceId = sanitizeAmountId(`${tokenId}:price`) || `${tokenId}:price`
    cleaned.market = {
      id: `${tokenId}:market`,
      price: {
        id: priceId,
        value: token.price,
        currency: Currency.Usd,
        __typename: 'Amount' as const,
      },
      __typename: GraphQLTypename.TokenMarket as const,
    }
  }

  // 保留其他可选字段
  if (token.standard) {cleaned.standard = token.standard}
  if (token.feeData) {
    if (isFeeDataArray(token.feeData)) {
      cleaned.feeData = token.feeData[0]
    } else if (typeof token.feeData === 'object' && token.feeData !== null && !Array.isArray(token.feeData)) {
      cleaned.feeData = token.feeData as FeeData
    }
  }
  if (token.protectionInfo) {cleaned.protectionInfo = token.protectionInfo}
  if (token.isBridged !== undefined) {cleaned.isBridged = token.isBridged}
  if (token.price !== undefined) {cleaned.price = token.price}
  if (token.priceChange24h !== undefined) {cleaned.priceChange24h = token.priceChange24h}
  if (token.priceChange1h !== undefined) {cleaned.priceChange1h = token.priceChange1h}
  if (token.__typename) {cleaned.__typename = token.__typename}

  return cleaned
}

/**
 * 根据 V4 PoolKey（token0, token1, fee, tickSpacing, hooks）计算 poolId（bytes32）
 * 与链上 PoolIdLibrary.toId(keccak256(abi.encode(poolKey))) 一致
 */
function computeV4PoolId(
  token0Address: string,
  token1Address: string,
  feeTier: number | string,
  tickSpacing: number | string,
  hooksAddress: string
): string | null {
  try {
    const t0 = token0Address.trim().toLowerCase()
    const t1 = token1Address.trim().toLowerCase()
    const hooks = hooksAddress.trim().toLowerCase()
    if (!/^0x[a-f0-9]{40}$/.test(t0) || !/^0x[a-f0-9]{40}$/.test(t1) || !/^0x[a-f0-9]{40}$/.test(hooks)) {
      return null
    }
    const fee = typeof feeTier === 'string' ? parseInt(feeTier, 10) : Math.floor(Number(feeTier))
    const tick = typeof tickSpacing === 'string' ? parseInt(tickSpacing, 10) : Math.floor(Number(tickSpacing))
    if (!Number.isFinite(fee) || !Number.isFinite(tick)) {return null}
    const encoded = encodeAbiParameters(
      [
        { name: 'currency0', type: 'address' },
        { name: 'currency1', type: 'address' },
        { name: 'fee', type: 'uint24' },
        { name: 'tickSpacing', type: 'int24' },
        { name: 'hooks', type: 'address' },
      ],
      [t0 as `0x${string}`, t1 as `0x${string}`, fee, tick, hooks as `0x${string}`]
    )
    const hash = keccak256(encoded as `0x${string}`)
    return validateV4PoolId(hash, 'poolId')
  } catch {
    return null
  }
}

/**
 * 通过 V4 subgraph 用池地址（42 字符）反查 poolId（66 字符）
 * 若 subgraph 以地址为 id 则用返回的 token0/token1/feeTier/tickSpacing/hooks 计算 poolId
 */
async function resolveV4PoolIdFromAddress(chain: Chain, address: string): Promise<string | null> {
  const trimmed = address.trim().toLowerCase()
  if (trimmed.length !== 42 || !/^0x[a-f0-9]{40}$/.test(trimmed)) {return null}
  try {
    const client = createChainApolloClient(chain, ProtocolVersion.V4)
    const result = await client.query({
      query: GET_V4_POOL_QUERY,
      variables: { poolId: trimmed },
      fetchPolicy: 'network-only',
    })
    const pool = result.data?.pool as
      | { id: string; token0?: { id: string }; token1?: { id: string }; feeTier?: unknown; tickSpacing?: unknown; hooks?: string }
      | null
      | undefined
    if (!pool?.token0?.id || !pool.token1?.id || pool.hooks == null) {return null}
    const feeTier = pool.feeTier != null ? Number(pool.feeTier) : 3000
    const tickSpacing = pool.tickSpacing != null ? Number(pool.tickSpacing) : 60
    const hooks = typeof pool.hooks === 'string' ? pool.hooks : String(pool.hooks ?? '')
    if (!/^0x[a-f0-9]{40}$/.test(hooks)) {return null}
    const computed = computeV4PoolId(pool.token0.id, pool.token1.id, feeTier, tickSpacing, hooks)
    if (computed) {return computed}
    if (pool.id && (pool.id.length === 66 || pool.id.length === 64) && /^0x[a-f0-9]{62,64}$/.test(pool.id)) {
      return validateV4PoolId(pool.id, 'poolId')
    }
    return null
  } catch {
    return null
  }
}

/**
 * 对 localPools 中 id/address 为 42 字符的 V4 池，从 subgraph 反查 poolId 并写回 pool
 * 返回 { resolved, failed }
 */
async function resolveV4PoolIdsFromAddresses(
  pools: LocalPoolDataSource[]
): Promise<{ resolved: number; failed: number }> {
  let resolved = 0
  let failed = 0
  const v4With42 = pools.filter(
    (p) =>
      p.protocolVersion === 'V4' &&
      ((typeof p.id === 'string' && p.id.length === 42) || (typeof p.poolId === 'string' && p.poolId.length === 42))
  )
  for (const pool of v4With42) {
    const chain = validateAndNormalizeChain(pool.chain, pool.chainId)
    const address = (pool.id || pool.poolId || pool.address) as string
    if (!address || address.length !== 42) {continue}
    const poolId = await resolveV4PoolIdFromAddress(chain, address)
    if (poolId) {
      pool.poolId = poolId
      pool.id = poolId
      resolved++
    } else {
      failed++
    }
  }
  return { resolved, failed }
}

/**
 * 是否在 consolidate 时从 V4 子图拉取 rewardsCampaign 并写回 localPools（默认关闭，避免大批量子图请求）。
 * 开启：`CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH=1` 或 `yarn consolidate:unified-data-source:with-v4-rewards`
 */
function shouldPullV4RewardsFromSubgraph(): boolean {
  const v = process.env.CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH
  return v === '1' || v === 'true'
}

/**
 * 对 localPools 中 V4 bytes32 poolId 逐条查询 GET_V4_POOL_REWARDS_QUERY，合并到 pool.rewardsCampaign。
 * 仅子图（与 rewardsService.fetchV4PoolRewardsCampaignFromSubgraph 一致），不调用官方 Pools API。
 */
async function enrichV4PoolsRewardsFromSubgraph(pools: LocalPoolDataSource[]): Promise<{
  updated: number
  noCampaign: number
  skippedChain: number
  errors: number
}> {
  let updated = 0
  let noCampaign = 0
  let skippedChain = 0
  let errors = 0
  const concurrency = Math.max(
    1,
    Math.min(32, parseInt(process.env.CONSOLIDATE_V4_REWARDS_CONCURRENCY || '4', 10) || 4),
  )

  const candidates = pools.filter((p) => {
    if (p.protocolVersion !== 'V4') {
      return false
    }
    const raw = (p.poolId || p.id || '').trim()
    if (!raw) {
      return false
    }
    try {
      validateV4PoolId(raw, 'poolId')
      return true
    } catch {
      return false
    }
  })

  for (let i = 0; i < candidates.length; i += concurrency) {
    const chunk = candidates.slice(i, i + concurrency)
    await Promise.all(
      chunk.map(async (pool) => {
        const chainId = pool.chainId ?? (pool.chain ? getChainId(pool.chain as Chain) : null)
        const chain = validateAndNormalizeChain(pool.chain, chainId ?? undefined)
        if (chain === Chain.UnknownChain) {
          skippedChain++
          return
        }
        let poolId: string
        try {
          poolId = validateV4PoolId((pool.poolId || pool.id) as string, 'poolId')
        } catch {
          skippedChain++
          return
        }
        try {
          const data = await fetchV4PoolRewardsCampaignFromSubgraph(chain, poolId)
          if (!data) {
            noCampaign++
            return
          }
          pool.rewardsCampaign = {
            id: data.id,
            boostedApr: data.boostedApr,
            startTimestamp: data.startTimestamp ?? undefined,
            endTimestamp: data.endTimestamp ?? undefined,
            totalRewardAllocation: data.totalRewardAllocation ?? undefined,
            distributedRewards: data.distributedRewards ?? undefined,
            __typename: 'RewardsCampaign' as const,
          }
          updated++
        } catch {
          errors++
        }
      }),
    )
  }

  return { updated, noCampaign, skippedChain, errors }
}

const poolCleanStats = {
  droppedV3V4ZeroLiquidity: 0,
  normalizedV3V4LiquidityDecimals: 0,
  normalizedV3V4SqrtDecimals: 0,
}

const poolValidationRejectStats = {
  missingCore: 0,
  invalidChain: 0,
  token0Fields: 0,
  token1Fields: 0,
  v4NoPoolId: 0,
  v3v4ZeroLiquidity: 0,
}

function resetPoolValidationCounters(): void {
  poolCleanStats.droppedV3V4ZeroLiquidity = 0
  poolCleanStats.normalizedV3V4LiquidityDecimals = 0
  poolCleanStats.normalizedV3V4SqrtDecimals = 0
  poolValidationRejectStats.missingCore = 0
  poolValidationRejectStats.invalidChain = 0
  poolValidationRejectStats.token0Fields = 0
  poolValidationRejectStats.token1Fields = 0
  poolValidationRejectStats.v4NoPoolId = 0
  poolValidationRejectStats.v3v4ZeroLiquidity = 0
  resetTokenValidationRejectStats()
}

/**
 * 验证并清理 Pool 数据
 * 确保符合 LocalPoolDataSource 类型定义
 */
/**
 * Embed per-pool volume series from historicalPoolVolume.json into pool records
 * so v3Pool/v2Pair resolvers can serve historicalVolume without subgraph.
 */
function enrichPoolsHistoricalVolumeFromFile(
  pools: LocalPoolDataSource[],
  poolVolumeByChain: Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>> | undefined,
): number {
  if (!poolVolumeByChain || pools.length === 0) {
    return 0
  }
  let enriched = 0
  for (const pool of pools) {
    if (pool.historicalVolume && Array.isArray(pool.historicalVolume) && pool.historicalVolume.length > 0) {
      continue
    }
    const chainId = pool.chainId
    const rawAddress = pool.poolId ?? pool.address ?? pool.id
    if (chainId == null || rawAddress == null || typeof rawAddress !== 'string') {
      continue
    }
    const chainKey = String(chainId)
    const address = rawAddress.trim().toLowerCase()
    const series = poolVolumeByChain[chainKey]?.[address]
    if (series && Array.isArray(series) && series.length > 0) {
      pool.historicalVolume = series
      enriched++
    }
  }
  return enriched
}

function validateAndCleanPool(pool: LocalPoolDataSource): LocalPoolDataSource | null {
  // 基本验证
  if (!pool.id || !pool.protocolVersion || !pool.token0 || !pool.token1) {
    poolValidationRejectStats.missingCore++
    if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
      // eslint-disable-next-line no-console
      console.warn(`  pool 未通过: id=${String(pool.id)} — 缺少 id / protocolVersion / token0 / token1`)
    }
    return null
  }

  // 获取 chainId 和 chain
  const chainId = pool.chainId || (pool.chain ? getChainId(pool.chain) : null)
  if (!chainId || chainId < 1) {
    poolValidationRejectStats.invalidChain++
    if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
      // eslint-disable-next-line no-console
      console.warn(`  pool 未通过: id=${String(pool.id)} — chainId 无效`)
    }
    return null
  }
  // 获取并验证 chain 枚举值，确保符合 schema
  const chain = validateAndNormalizeChain(pool.chain, chainId)

  // 确保 token0 和 token1 有必要的字段
  if (!pool.token0.address || !pool.token0.chain) {
    poolValidationRejectStats.token0Fields++
    if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
      // eslint-disable-next-line no-console
      console.warn(`  pool 未通过: id=${String(pool.id)} — token0 缺少 address 或 chain`)
    }
    return null
  }
  if (!pool.token1.address || !pool.token1.chain) {
    poolValidationRejectStats.token1Fields++
    if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
      // eslint-disable-next-line no-console
      console.warn(`  pool 未通过: id=${String(pool.id)} — token1 缺少 address 或 chain`)
    }
    return null
  }

  // 创建清理后的 pool
  const cleaned: LocalPoolDataSource = {
    ...pool,
    id: pool.id,
    chain,
    chainId: Math.floor(chainId),
    protocolVersion: pool.protocolVersion,
    // 确保 token0 有 id 和有效的 chain
    token0: {
      ...pool.token0,
      id: pool.token0.id || `${chainId}:${pool.token0.address.toLowerCase()}`,
      chain: validateAndNormalizeChain(pool.token0.chain, chainId),
    },
    // 确保 token1 有 id 和有效的 chain
    token1: {
      ...pool.token1,
      id: pool.token1.id || `${chainId}:${pool.token1.address.toLowerCase()}`,
      chain: validateAndNormalizeChain(pool.token1.chain, chainId),
    },
  }

  // V4 Pool 需要合法的 poolId（0x + 64 hex = 66 字符，bytes32）和 hook
  if (pool.protocolVersion === 'V4') {
    // 按优先级尝试从 pool.poolId / pool.id / pool.address 中解析合法的 V4 poolId
    const candidates = [pool.poolId, pool.id, pool.address].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    )

    let normalizedPoolId: string | null = null

    for (const candidate of candidates) {
      try {
        normalizedPoolId = validateV4PoolId(candidate, 'poolId')
        break
      } catch {
        // 仅 VERBOSE_LOGS 时逐条打印；42 字符为地址格式，属常见误用，不逐条打
        if (
          process.env.NODE_ENV === 'development' &&
          process.env.VERBOSE_LOGS === 'true' &&
          candidate.length !== 42
        ) {
          // eslint-disable-next-line no-console
          console.warn('validateAndCleanPool: Invalid V4 poolId candidate, skipping candidate', {
            poolIdCandidate: candidate,
            originalPoolId: pool.poolId,
            id: pool.id,
            length: candidate.length,
          })
        }
      }
    }

    // 如果没有任何合法的 V4 poolId，则丢弃该 V4 池，不写入 unifiedDataSource
    if (!normalizedPoolId) {
      poolValidationRejectStats.v4NoPoolId++
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        const idLen = typeof pool.id === 'string' ? pool.id.length : 0
        const addressLike = idLen === 42 ? ' id/address is 42 chars (Ethereum address);' : ''
        // eslint-disable-next-line no-console
        console.warn('validateAndCleanPool: Dropping V4 pool without valid poolId', {
          id: pool.id,
          poolId: pool.poolId,
          address: pool.address,
          chain,
          note:
            `V4 pools require a bytes32 poolId (0x + 64 or 62 hex).${addressLike} ` +
            'Excluded from unifiedDataSource.json.',
        })
      }
      if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
        // eslint-disable-next-line no-console
        console.warn(
          `  pool 未通过: id=${String(pool.id)} — V4 无有效 bytes32 poolId（可先跑脚本从子图反查 42 字符地址）`,
        )
      }
      return null
    }

    cleaned.poolId = normalizedPoolId

    // 确保 hook 字段存在（V4 必需），并且有 id 和 address
    if (pool.hook) {
      cleaned.hook = {
        id: pool.hook.id || `${pool.id}:hook`,
        address: pool.hook.address || '',
      }
    } else {
      // 如果 V4 pool 没有 hook，创建一个默认的 hook（使用规范化后的 poolId 作为地址）
      cleaned.hook = {
        id: `${pool.id}:hook`,
        address: normalizedPoolId,
      }
    }
  } else {
    // V2/V3 Pool 需要 address
    if (!pool.address) {
      cleaned.address = pool.id
    }
  }

  // 确保 totalLiquidity 有 value 字段（必需字段）
  // 验证脚本期望 totalLiquidity 是一个 Amount 对象（有 value 字段）
  // 同时保留 totalLiquidityAmount 用于 resolver
  let totalLiquidityAmount: Amount | undefined

  if (pool.totalLiquidity) {
    if (typeof pool.totalLiquidity === 'string') {
      const liquidityValue = parseFloat(pool.totalLiquidity)
      // 创建 Amount 格式（验证脚本期望 totalLiquidity 是对象格式）
      totalLiquidityAmount = {
        id: `${pool.id}:totalLiquidity`,
        value: !isNaN(liquidityValue) ? liquidityValue : 0,
        currency: Currency.Usd,
        __typename: 'Amount' as const,
      }
      // 设置 totalLiquidity 为 Amount 格式（验证脚本期望）
      cleaned.totalLiquidity = totalLiquidityAmount
      // 保留原始字符串格式（如果需要）
      // cleaned.totalLiquidity = pool.totalLiquidity
    } else if (typeof pool.totalLiquidity === 'object' && pool.totalLiquidity !== null) {
      // 确保 Amount 对象有 value 字段
      totalLiquidityAmount = {
        ...pool.totalLiquidity,
        id: pool.totalLiquidity.id || `${pool.id}:totalLiquidity`,
        value: typeof pool.totalLiquidity.value === 'number' ? pool.totalLiquidity.value : parseFloat(String(pool.totalLiquidity.value)) || 0,
        currency: pool.totalLiquidity.currency || Currency.Usd,
        __typename: pool.totalLiquidity.__typename || ('Amount' as const),
      }
      cleaned.totalLiquidity = totalLiquidityAmount
    }
  } else if (pool.totalLiquidityAmount) {
    // 如果已经有 totalLiquidityAmount，确保它有 value
    totalLiquidityAmount = {
      ...pool.totalLiquidityAmount,
      id: pool.totalLiquidityAmount.id || `${pool.id}:totalLiquidity`,
      value: typeof pool.totalLiquidityAmount.value === 'number' ? pool.totalLiquidityAmount.value : parseFloat(String(pool.totalLiquidityAmount.value)) || 0,
      currency: pool.totalLiquidityAmount.currency || Currency.Usd,
      __typename: pool.totalLiquidityAmount.__typename || ('Amount' as const),
    }
    // 同时设置 totalLiquidity（验证脚本期望）
    cleaned.totalLiquidity = totalLiquidityAmount
  } else {
    // 如果没有 totalLiquidity，尝试从 totalValueLockedUSD 创建
    let liquidityValue = 0
    if (pool.totalValueLockedUSD) {
      liquidityValue = typeof pool.totalValueLockedUSD === 'object'
        ? (typeof pool.totalValueLockedUSD.value === 'number' ? pool.totalValueLockedUSD.value : parseFloat(String(pool.totalValueLockedUSD.value)) || 0)
        : (parseFloat(String(pool.totalValueLockedUSD)) || 0)
    }
    totalLiquidityAmount = {
      id: `${pool.id}:totalLiquidity`,
      value: liquidityValue,
      currency: Currency.Usd,
      __typename: 'Amount' as const,
    }
    // 设置 totalLiquidity（验证脚本期望）
    cleaned.totalLiquidity = totalLiquidityAmount
  }

  // 确保 totalLiquidityAmount 也设置（用于 resolver）
  if (totalLiquidityAmount) {
    // 清理 totalLiquidityAmount.id，确保符合模式 ^[\w:]+$
    if (totalLiquidityAmount.id) {
      totalLiquidityAmount.id = sanitizeAmountId(totalLiquidityAmount.id) || totalLiquidityAmount.id
    }
    cleaned.totalLiquidityAmount = totalLiquidityAmount
  }

  // Plausible 24h volume only — never promote lifetime volumeUSD into volume24h.
  const plausibleVolume24h = extractPlausiblePoolDayVolumeUsd(pool)
  if (plausibleVolume24h != null) {
    const volume24hId = pool.volume24h?.id || `${pool.id}:volume24h`
    cleaned.volume24h = {
      id: sanitizeAmountId(volume24hId) || volume24hId,
      value: plausibleVolume24h,
      currency: Currency.Usd,
      __typename: 'Amount' as const,
    }
  }

  // 清理其他 Amount 类型的 id（如果存在）
  if (cleaned.totalLiquidity && typeof cleaned.totalLiquidity === 'object' && cleaned.totalLiquidity.id) {
    cleaned.totalLiquidity.id = sanitizeAmountId(cleaned.totalLiquidity.id) || cleaned.totalLiquidity.id
  }
  if (cleaned.totalValueLockedUSD?.id) {
    cleaned.totalValueLockedUSD.id = sanitizeAmountId(cleaned.totalValueLockedUSD.id) || cleaned.totalValueLockedUSD.id
  }
  if (cleaned.volumeUSD?.id) {
    cleaned.volumeUSD.id = sanitizeAmountId(cleaned.volumeUSD.id) || cleaned.volumeUSD.id
  }
  if (cleaned.volume30d?.id) {
    cleaned.volume30d.id = sanitizeAmountId(cleaned.volume30d.id) || cleaned.volume30d.id
  }
  if (cleaned.totalLiquidityPercentChange24h?.id) {
    cleaned.totalLiquidityPercentChange24h.id = sanitizeAmountId(cleaned.totalLiquidityPercentChange24h.id) || cleaned.totalLiquidityPercentChange24h.id
  }

  // 保留其他字段
  if (pool.token0Supply) {cleaned.token0Supply = pool.token0Supply}
  if (pool.token1Supply) {cleaned.token1Supply = pool.token1Supply}

  // ✅ 清理和验证 feeTier 字段（V3/V4 pools 必需）
  // 在生成 localPools.json 时就清理掉脏数据，确保前端不会收到 NaN 值
  if (pool.protocolVersion === 'V3' || pool.protocolVersion === 'V4') {
    // V3/V4 pools 必须有 feeTier
    const cleanedFeeTier = cleanFeeTier(pool.feeTier)
    if (cleanedFeeTier !== null && !isNaN(cleanedFeeTier) && isFinite(cleanedFeeTier)) {
      // ✅ 确保是有效的整数（前端需要整数用于 BigInt 转换）
      cleaned.feeTier = Math.round(cleanedFeeTier)
    } else {
      // ✅ 如果 feeTier 无效，使用默认值 3000（0.3%）
      // 这样确保前端始终收到有效的整数，不会出现 NaN 错误
      cleaned.feeTier = 3000
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        console.warn(`validateAndCleanPool: Invalid feeTier for ${pool.protocolVersion} pool ${pool.id}, using default 3000 (0.3%)`, {
          poolId: pool.id,
          originalFeeTier: pool.feeTier,
          protocolVersion: pool.protocolVersion,
        })
      }
    }
  } else if (pool.feeTier !== undefined) {
    // V2 pools 不使用 feeTier，但如果存在也清理一下（保持数据一致性）
    const cleanedFeeTier = cleanFeeTier(pool.feeTier)
    if (cleanedFeeTier !== null && !isNaN(cleanedFeeTier) && isFinite(cleanedFeeTier)) {
      cleaned.feeTier = Math.round(cleanedFeeTier)
    }
    // V2 pools 的 feeTier 可以忽略，不设置默认值
  }

  // V3/V4 池：统一清理 BigInt 敏感字段，避免运行时出现 "Cannot convert x.xx to a BigInt"
  const dropZeroLiqV3V4Pools = envIsTruthy('CONSOLIDATE_DROP_V3V4_POOLS_WITH_ZERO_LIQUIDITY')
  if (pool.protocolVersion === 'V3' || pool.protocolVersion === 'V4') {
    const liquiditySource = pool.liquidity ?? pool.totalLiquidity ?? pool.totalLiquidityAmount?.value
    const normalizedLiquidity = toBigIntSafeString(
      liquiditySource === undefined ? undefined : String(liquiditySource)
    )
    if (normalizedLiquidity === '0') {
      poolValidationRejectStats.v3v4ZeroLiquidity++
      if (dropZeroLiqV3V4Pools) {
        poolCleanStats.droppedV3V4ZeroLiquidity++
        if (envIsTruthy('CONSOLIDATE_LOG_REJECTED_POOLS')) {
          // eslint-disable-next-line no-console
          console.warn(
            `  pool 未通过: id=${String(pool.id)} — V3/V4 流动性归一为 0（因 CONSOLIDATE_DROP_V3V4_POOLS_WITH_ZERO_LIQUIDITY=1 已剔除）`,
          )
        }
        return null
      }
    }
    if (pool.liquidity !== undefined && String(pool.liquidity).includes('.') && String(pool.liquidity) !== normalizedLiquidity) {
      poolCleanStats.normalizedV3V4LiquidityDecimals++
    }
    cleaned.liquidity = normalizedLiquidity

    if (pool.sqrtPrice !== undefined && pool.sqrtPrice !== null && String(pool.sqrtPrice).trim() !== '') {
      const normalizedSqrt = toBigIntSafeString(String(pool.sqrtPrice))
      if (normalizedSqrt !== '0') {
        if (String(pool.sqrtPrice).includes('.') && String(pool.sqrtPrice) !== normalizedSqrt) {
          poolCleanStats.normalizedV3V4SqrtDecimals++
        }
        cleaned.sqrtPrice = normalizedSqrt
      }
    }
  }

  if (pool.token0Price !== undefined) {cleaned.token0Price = pool.token0Price}
  if (pool.token1Price !== undefined) {cleaned.token1Price = pool.token1Price}
  if (pool.txCount !== undefined) {cleaned.txCount = pool.txCount}
  if (pool.volumeUSD) {cleaned.volumeUSD = pool.volumeUSD}
  if (pool.volume30d) {cleaned.volume30d = pool.volume30d}
  if (pool.historicalVolume) {cleaned.historicalVolume = pool.historicalVolume}
  if (pool.priceHistory) {cleaned.priceHistory = pool.priceHistory}
  if (pool.totalValueLockedUSD) {cleaned.totalValueLockedUSD = pool.totalValueLockedUSD}
  if (pool.totalValueLockedETH) {cleaned.totalValueLockedETH = pool.totalValueLockedETH}
  if (pool.apr) {cleaned.apr = pool.apr}

  // 确保 rewardsCampaign 有必需的字段（id 和 boostedApr）
  if (pool.rewardsCampaign) {
    cleaned.rewardsCampaign = {
      ...pool.rewardsCampaign,
      // 确保 id 存在（必需字段）
      id: pool.rewardsCampaign.id || `${pool.id}:rewardsCampaign`,
      // 确保 boostedApr 存在（必需字段）
      boostedApr: pool.rewardsCampaign.boostedApr ?? 0,
      // 保留其他可选字段
      startTimestamp: pool.rewardsCampaign.startTimestamp,
      endTimestamp: pool.rewardsCampaign.endTimestamp,
      totalRewardAllocation: pool.rewardsCampaign.totalRewardAllocation,
      distributedRewards: pool.rewardsCampaign.distributedRewards,
    }
  }
  if (pool.createdAt !== undefined) {cleaned.createdAt = pool.createdAt}
  if (pool.createdAtTimestamp !== undefined) {cleaned.createdAtTimestamp = pool.createdAtTimestamp}
  if (pool.createdAtBlockNumber !== undefined) {cleaned.createdAtBlockNumber = pool.createdAtBlockNumber}
  if (pool.updatedAt !== undefined) {cleaned.updatedAt = pool.updatedAt}

  return cleaned
}

/**
 * 验证和清理历史协议统计数据点
 * 确保 tvl 和 volume 是对象格式，且包含 v2, v3, v4 字段，符合 schema
 */
function validateAndCleanProtocolStatsDataPoint(
  point: HistoricalProtocolStatsDataPointStructure
): HistoricalProtocolStatsDataPointStructure {
  // 验证必需字段 timestamp
  if (typeof point.timestamp !== 'number' || isNaN(point.timestamp) || !isFinite(point.timestamp)) {
    throw new Error('validateAndCleanProtocolStatsDataPoint: Invalid timestamp in HistoricalProtocolStatsDataPointStructure')
  }

  // 验证 tvl 对象（必须包含 v2, v3, v4）
  if (!point.tvl || typeof point.tvl !== 'object' || Array.isArray(point.tvl)) {
    throw new Error('validateAndCleanProtocolStatsDataPoint: Invalid tvl in HistoricalProtocolStatsDataPointStructure')
  }
  const tvlV2 = typeof point.tvl.v2 === 'number' ? point.tvl.v2 : typeof point.tvl.v2 === 'string' ? parseFloat(point.tvl.v2) : NaN
  const tvlV3 = typeof point.tvl.v3 === 'number' ? point.tvl.v3 : typeof point.tvl.v3 === 'string' ? parseFloat(point.tvl.v3) : NaN
  const tvlV4 = typeof point.tvl.v4 === 'number' ? point.tvl.v4 : typeof point.tvl.v4 === 'string' ? parseFloat(point.tvl.v4) : NaN

  if (isNaN(tvlV2) || isNaN(tvlV3) || isNaN(tvlV4) || !isFinite(tvlV2) || !isFinite(tvlV3) || !isFinite(tvlV4)) {
    throw new Error('validateAndCleanProtocolStatsDataPoint: Invalid tvl values in HistoricalProtocolStatsDataPointStructure')
  }

  // 验证 volume 对象（必须包含 v2, v3, v4）
  if (!point.volume || typeof point.volume !== 'object' || Array.isArray(point.volume)) {
    throw new Error('validateAndCleanProtocolStatsDataPoint: Invalid volume in HistoricalProtocolStatsDataPointStructure')
  }
  const volumeV2 = typeof point.volume.v2 === 'number' ? point.volume.v2 : typeof point.volume.v2 === 'string' ? parseFloat(point.volume.v2) : NaN
  const volumeV3 = typeof point.volume.v3 === 'number' ? point.volume.v3 : typeof point.volume.v3 === 'string' ? parseFloat(point.volume.v3) : NaN
  const volumeV4 = typeof point.volume.v4 === 'number' ? point.volume.v4 : typeof point.volume.v4 === 'string' ? parseFloat(point.volume.v4) : NaN

  if (isNaN(volumeV2) || isNaN(volumeV3) || isNaN(volumeV4) || !isFinite(volumeV2) || !isFinite(volumeV3) || !isFinite(volumeV4)) {
    throw new Error('validateAndCleanProtocolStatsDataPoint: Invalid volume values in HistoricalProtocolStatsDataPointStructure')
  }

  // 验证 currency（可选，默认为 USD）
  const currency = typeof point.currency === 'string' ? point.currency : 'USD'

  return {
    timestamp: Math.floor(point.timestamp),
    tvl: {
      v2: Math.max(0, tvlV2),
      v3: Math.max(0, tvlV3),
      v4: Math.max(0, tvlV4),
    },
    volume: {
      v2: Math.max(0, volumeV2),
      v3: Math.max(0, volumeV3),
      v4: Math.max(0, volumeV4),
    },
    currency,
  }
}

/**
 * 验证并清理 Portfolio 数据
 * 确保符合 LocalPortfolioDataSource 类型定义
 */
function validateAndCleanPortfolio(portfolio: LocalPortfolioDataSource): LocalPortfolioDataSource | null {
  // 基本验证
  if (!portfolio.id || !portfolio.ownerAddress) {
    return null
  }

  // 创建清理后的 portfolio
  const cleaned: LocalPortfolioDataSource = {
    ...portfolio,
    // 确保 tokenBalances 中的每个余额都有 isHidden 字段（默认 false）
    tokenBalances: portfolio.tokenBalances?.map((balance) => ({
      ...balance,
      isHidden: balance.isHidden ?? false,
    })),
  }

  return cleaned
}

/**
 * 验证 URI 格式（符合 JSON Schema format: "uri"）
 * JSON Schema 的 uri 格式要求完整的 URI（包含协议）
 */
function isValidURI(uri: string): boolean {
  if (!uri || typeof uri !== 'string') {
    return false
  }
  // JSON Schema format: "uri" 要求完整的 URI（包含协议）
  try {
    // 尝试使用 URL 构造函数验证（接受 http, https, file 等协议）
    if (uri.startsWith('http://') || uri.startsWith('https://')) {
      new URL(uri)
      return true
    }
    // 支持 ipfs:// 协议
    if (uri.startsWith('ipfs://')) {
      // ipfs://QmXfzKRvjZz3u5JRgC4v5mGVbm9ahrUiB4DgzHBsnWbTMM
      const ipfsPath = uri.substring(7)
      return ipfsPath.length > 0 && !ipfsPath.includes(' ')
    }
    // 支持 data: URI
    if (uri.startsWith('data:')) {
      return uri.length > 5
    }
    // 其他协议（如 file://, ftp:// 等）
    if (uri.includes('://')) {
      try {
        new URL(uri)
        return true
      } catch {
        return false
      }
    }
    // 相对路径不符合 format: "uri"，返回 false
    return false
  } catch {
    return false
  }
}

/**
 * 将相对路径或无效 URI 转换为有效的 URI
 * 如果无法转换，返回 null
 */
function normalizeURI(uri: string, baseUrl: string = BASE_URL): string | null {
  if (!uri || typeof uri !== 'string') {
    return null
  }

  // 如果已经是有效的 URI，直接返回
  if (isValidURI(uri)) {
    return uri
  }

  // 如果是相对路径，转换为完整的 URI
  if (uri.startsWith('/')) {
    try {
      const base = new URL(baseUrl)
      return new URL(uri, base).toString()
    } catch {
      return null
    }
  }

  // 如果是不包含协议的路径，尝试添加 https://
  if (!uri.includes('://') && uri.length > 0) {
    try {
      // 尝试作为相对路径处理
      const base = new URL(baseUrl)
      return new URL(uri, base).toString()
    } catch {
      return null
    }
  }

  return null
}

/**
 * 验证并清理 NFT 数据
 * 确保 collection.imageUrl 是有效的 URI 格式
 */
function validateAndCleanNFT(nft: NFTAssetDataSourceStructure): NFTAssetDataSourceStructure | null {
  // 基本验证
  if (!nft.id && !nft.tokenId) {
    return null
  }

  const cleaned = { ...nft }

  // 验证和清理 collection.imageUrl
  if (cleaned.collection?.imageUrl) {
    const normalized = normalizeURI(cleaned.collection.imageUrl)
    if (normalized) {
      cleaned.collection.imageUrl = normalized
    } else {
      // 如果无法规范化，移除 imageUrl
      delete cleaned.collection.imageUrl
    }
  }

  // 验证和清理 imageUrl（NFT 自身的）
  if (cleaned.imageUrl) {
    const normalized = normalizeURI(cleaned.imageUrl)
    if (normalized) {
      cleaned.imageUrl = normalized
    } else {
      delete cleaned.imageUrl
    }
  }

  // 验证和清理 animationUrl
  if (cleaned.animationUrl) {
    const normalized = normalizeURI(cleaned.animationUrl)
    if (normalized) {
      cleaned.animationUrl = normalized
    } else {
      delete cleaned.animationUrl
    }
  }

  return cleaned
}

/**
 * 清理 Amount id，确保符合模式 ^[\w:]+$
 * 将不符合模式的字符替换为下划线
 */
function sanitizeAmountId(id: string | undefined): string | undefined {
  if (!id || typeof id !== 'string') {
    return id
  }
  // 模式 ^[\w:]+$ 允许：字母、数字、下划线和冒号
  // 将不符合模式的字符替换为下划线
  const sanitized = id.replace(/[^\w:]/g, '_')
  return sanitized
}

/**
 * 验证并清理 Transaction 数据
 * 确保 type 字段只包含允许的值: ["SWAP", "MINT", "BURN"]
 * 确保 usdValue.id 符合模式 ^[\w:]+$
 */
function validateAndCleanTransaction(
  transaction: LocalTransactionDataSource
): LocalTransactionDataSource | null {
  // 基本验证：至少需要 hash、transactionHash 或 id 之一
  if (!transaction.hash && !transaction.transactionHash && !transaction.id) {
    return null
  }

  // 验证并清理 type 字段
  const validTypes: readonly string[] = ['SWAP', 'MINT', 'BURN']
  const cleanedTransaction = { ...transaction }

  if (cleanedTransaction.type && typeof cleanedTransaction.type === 'string') {
    if (!validTypes.includes(cleanedTransaction.type)) {
      // 如果 type 无效，设置为默认值 "SWAP"
      cleanedTransaction.type = 'SWAP'
    }
  }

  // 清理 usdValue.id，确保符合模式 ^[\w:]+$
  if (cleanedTransaction.usdValue?.id) {
    const sanitizedId = sanitizeAmountId(cleanedTransaction.usdValue.id)
    if (sanitizedId) {
      cleanedTransaction.usdValue = {
        ...cleanedTransaction.usdValue,
        id: sanitizedId,
      }
    }
  }

  return cleanedTransaction
}

/**
 * 主函数：整合数据源
 */
async function consolidateDataSource() {
  resetPoolValidationCounters()

  console.log('='.repeat(80))
  console.log('数据源整合 - 生成统一数据源文件')
  console.log('使用类型: backend/src/types/dataSource.types.ts')
  console.log(`包含: ${Object.keys(DATA_SOURCE_FILES).length} 个 JSON 数据源文件 + token-logos 图片目录`)
  console.log('='.repeat(80))
  console.log()

  // 1. 加载现有数据源
  console.log('📂 加载现有数据源文件...')
  const existingData = loadExistingDataSources()
  console.log()

  // 1.5 对 id/address 为 42 字符的 V4 池，从 subgraph 反查 poolId 并更新源数据
  if (existingData.pools && existingData.pools.length > 0) {
    const { resolved, failed } = await resolveV4PoolIdsFromAddresses(existingData.pools)
    if (resolved > 0) {
      console.log(`  ✓ 从 subgraph 反查并补全 ${resolved} 个 V4 poolId（原为 42 字符地址）`)
      try {
        fs.writeFileSync(
          DATA_SOURCE_FILES.pools,
          JSON.stringify(existingData.pools, null, 2),
          'utf-8'
        )
        console.log(`  ✓ 已写回 localPools.json（${existingData.pools.length} 条）`)
      } catch (writeErr) {
        console.warn('  ⚠ 写回 localPools.json 失败:', writeErr instanceof Error ? writeErr.message : writeErr)
      }
    }
    if (failed > 0 && process.env.NODE_ENV === 'development') {
      console.log(`  ⚠ ${failed} 个 V4 池反查 poolId 未命中（subgraph 无该地址或非 V4 池）`)
    }
  }

  if (existingData.pools && existingData.pools.length > 0 && shouldPullV4RewardsFromSubgraph()) {
    console.log('\n📡 从 V4 子图拉取 rewardsCampaign（CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH=1）…')
    const r = await enrichV4PoolsRewardsFromSubgraph(existingData.pools)
    console.log(
      `  ✓ 已写入 rewardsCampaign: ${r.updated} 个池；子图无活动/空: ${r.noCampaign}；链无效跳过: ${r.skippedChain}；错误: ${r.errors}`,
    )
    if (r.updated > 0) {
      try {
        fs.writeFileSync(DATA_SOURCE_FILES.pools, JSON.stringify(existingData.pools, null, 2), 'utf-8')
        console.log(`  ✓ 已写回 localPools.json（含 rewardsCampaign）`)
      } catch (writeErr) {
        console.warn('  ⚠ 写回 localPools.json 失败:', writeErr instanceof Error ? writeErr.message : writeErr)
      }
    }
  }

  const historicalPoolVolumeData = loadJsonFile<
    Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
  >(DATA_SOURCE_FILES.historicalPoolVolume, isHistoricalVolumeData)
  if (existingData.pools && historicalPoolVolumeData) {
    const poolVolumeEnriched = enrichPoolsHistoricalVolumeFromFile(existingData.pools, historicalPoolVolumeData)
    if (poolVolumeEnriched > 0) {
      console.log(`  ✓ 从 historicalPoolVolume.json 补全 pool.historicalVolume: ${poolVolumeEnriched} 个池`)
    }
  }

  // 2. 验证和清理数据
  console.log('🔄 验证和清理数据...')
  const validatedTokens: LocalTokenDataSource[] = []
  const validatedPools: LocalPoolDataSource[] = []
  const validatedPortfolios: LocalPortfolioDataSource[] = []

  if (existingData.tokens) {
    for (const token of existingData.tokens) {
      const cleaned = validateAndCleanToken(token)
      if (cleaned) {
        validatedTokens.push(cleaned)
      }
    }
    console.log(`  ✓ 验证 ${validatedTokens.length}/${existingData.tokens.length} 个 tokens`)
    const droppedTokens = existingData.tokens.length - validatedTokens.length
    if (droppedTokens > 0) {
      const detail = formatTokenRejectSummary()
      console.log(
        `  ℹ ${droppedTokens} 个 token 未通过校验已排除` +
          (detail ? `（${detail}）` : '') +
          '；逐条原因: CONSOLIDATE_LOG_REJECTED_TOKENS=1',
      )
    }
  }

  // 用 historicalPrice.json 为 tokens 补全 market.price / priceHigh52W / priceLow52W
  const enrichedCount = enrichTokenMarketFromHistoricalPrice(validatedTokens, existingData.historical?.price)
  if (enrichedCount > 0) {
    console.log(`  ✓ 从 historicalPrice 补全 token market: ${enrichedCount} 个 token 已设置 price / priceHigh52W / priceLow52W`)
  }

  // 为仅有 market.price 的 token 在 historicalPrice 中回填一段 [{ timestamp, price }, ...]
  const mergedHistoricalPrice = backfillHistoricalPriceFromTokens(existingData.historical?.price, validatedTokens)
  if (shouldDensifyHistoricalPriceStubs() && Object.keys(mergedHistoricalPrice).length > 0) {
    const stepSec = getHistoricalPriceDensifyStepSec()
    const maxMid = getHistoricalPriceDensifyMaxIntermediate()
    const densifiedCount = densifyTwoPointHistoricalPriceStubs(mergedHistoricalPrice, stepSec, maxMid)
    if (densifiedCount > 0) {
      console.log(
        `  ✓ historical.price 加密 2 点桩序列: ${densifiedCount} 个 token 已插入中间价点（步长 ${stepSec}s，最多 ${maxMid} 个中间点）`,
      )
    }
  }
  if (Object.keys(mergedHistoricalPrice).length > 0) {
    if (!existingData.historical) {existingData.historical = {}}
    existingData.historical.price = mergedHistoricalPrice
  }

  if (existingData.pools) {
    for (const pool of existingData.pools) {
      const cleaned = validateAndCleanPool(pool)
      if (cleaned) {
        validatedPools.push(cleaned)
      }
    }
    console.log(`  ✓ 验证 ${validatedPools.length}/${existingData.pools.length} 个 pools`)
    const droppedPools = existingData.pools.length - validatedPools.length
    if (droppedPools > 0) {
      const p = poolValidationRejectStats
      console.log(
        `  ⚠ ${droppedPools} 个 pool 未通过验证已排除 — 原因摘要: ` +
          `缺核心字段=${p.missingCore}, chainId 无效=${p.invalidChain}, token0 缺字段=${p.token0Fields}, ` +
          `token1 缺字段=${p.token1Fields}, V4 无有效 poolId=${p.v4NoPoolId}, ` +
          `V3/V4 流动性为 0=${p.v3v4ZeroLiquidity}（默认已保留；因零流动性剔除=${poolCleanStats.droppedV3V4ZeroLiquidity}；` +
          '若要剔除: CONSOLIDATE_DROP_V3V4_POOLS_WITH_ZERO_LIQUIDITY=1）',
      )
      console.log('  ℹ 逐条 pool 原因: CONSOLIDATE_LOG_REJECTED_POOLS=1')
    }
    if (
      poolCleanStats.droppedV3V4ZeroLiquidity > 0 ||
      poolCleanStats.normalizedV3V4LiquidityDecimals > 0 ||
      poolCleanStats.normalizedV3V4SqrtDecimals > 0
    ) {
      console.log(
        `  ℹ pools 预清洗统计: droppedV3V4ZeroLiquidity=${poolCleanStats.droppedV3V4ZeroLiquidity}, ` +
          `normalizedV3V4LiquidityDecimals=${poolCleanStats.normalizedV3V4LiquidityDecimals}, ` +
          `normalizedV3V4SqrtDecimals=${poolCleanStats.normalizedV3V4SqrtDecimals}`
      )
    }
  }

  if (existingData.portfolios) {
    for (const portfolio of existingData.portfolios) {
      const cleaned = validateAndCleanPortfolio(portfolio)
      if (cleaned) {
        validatedPortfolios.push(cleaned)
      }
    }
    console.log(`  ✓ 验证 ${validatedPortfolios.length}/${existingData.portfolios.length} 个 portfolios`)
  }

  const skipPoolDrivenMarket =
    process.env.CONSOLIDATE_SKIP_POOL_DRIVEN_TOKEN_MARKET === '1' ||
    process.env.CONSOLIDATE_SKIP_POOL_DRIVEN_TOKEN_MARKET === 'true'
  if (!skipPoolDrivenMarket && validatedPools.length > 0 && validatedTokens.length > 0) {
    const poolMarketUpdated = enrichTokenMarketFromPoolsAggregation(validatedTokens, validatedPools)
    if (poolMarketUpdated > 0) {
      console.log(
        `  ✓ 从 pools 聚合补全 token.market（volume/TVL/多周期估算，50/50 分摊）: ${poolMarketUpdated} 个 token`,
      )
    }
  }

  if (shouldWriteEnrichedLocalTokens() && validatedTokens.length > 0) {
    try {
      fs.writeFileSync(DATA_SOURCE_FILES.tokens, JSON.stringify(validatedTokens, null, 2), 'utf-8')
      console.log(`  ✓ 已写回 localTokens.json（${validatedTokens.length} 条，含 historical/pools 等 enrich）`)
    } catch (writeErr) {
      console.warn('  ⚠ 写回 localTokens.json 失败:', writeErr instanceof Error ? writeErr.message : writeErr)
    }
  }

  console.log()

  // 3. 构建统一数据源
  console.log('📦 构建统一数据源结构...')
  // 显式使用 VersionInfo 和 UnifiedDataSourceMetadata 类型确保类型安全
  const version: VersionInfo = {
    major: 1,
    minor: 0,
    patch: 0,
  }

  const metadata: UnifiedDataSourceMetadata = {
    version,
    generatedAt: new Date().toISOString(),
    // description 必须符合模式 ^[\w\.,:]+$（不能包含空格）
    description: 'The.list.of.tokens.compatible.with.the.Uniswap.Interface,generated.by.the.Uniswap.Protocol',
  }

  const unifiedData: UnifiedDataSourceStructureLocal = {
    metadata,
    tokens: validatedTokens,
    pools: includePoolsInUnifiedDataSource() ? validatedPools : [],
    portfolios: validatedPortfolios,
  }

  if (!includePoolsInUnifiedDataSource() && validatedPools.length > 0) {
    console.log(
      `  ℹ unifiedDataSource.json 中 pools 为空（已校验 ${validatedPools.length} 条，数据仍在 localPools.json）；默认本会写入 pools，排除请设置 UNIFIED_DATA_SOURCE_EXCLUDE_POOLS=1`,
    )
  }

  // 包含 NFTs（验证和清理）
  if (existingData.nfts && existingData.nfts.length > 0) {
    const validatedNFTs: NFTAssetDataSourceStructure[] = []
    let invalidImageUrlCount = 0

    for (const nft of existingData.nfts) {
      const cleaned = validateAndCleanNFT(nft)
      if (cleaned) {
        // 检查是否有 imageUrl 被修复或移除
        const originalCollectionImageUrl = nft.collection?.imageUrl
        const cleanedCollectionImageUrl = cleaned.collection?.imageUrl
        if (
          originalCollectionImageUrl &&
          originalCollectionImageUrl !== cleanedCollectionImageUrl
        ) {
          invalidImageUrlCount++
        }
        validatedNFTs.push(cleaned)
      }
    }

    unifiedData.nfts = validatedNFTs
    console.log(`  ✓ 验证并清理 ${validatedNFTs.length}/${existingData.nfts.length} 个 NFTs`)
    if (invalidImageUrlCount > 0) {
      console.log(`  ⚠ 修复了 ${invalidImageUrlCount} 个无效的 imageUrl`)
    }
  }

  // 包含 Transactions（验证和清理）
  if (existingData.transactions && existingData.transactions.length > 0) {
    const validatedTransactions: LocalTransactionDataSource[] = []
    let invalidTypeCount = 0

    for (const transaction of existingData.transactions) {
      const originalType = transaction.type
      const cleaned = validateAndCleanTransaction(transaction)
      if (cleaned) {
        // 只有在原始 type 存在且被修改时才计数
        if (originalType && originalType !== cleaned.type) {
          invalidTypeCount++
        }
        validatedTransactions.push(cleaned)
      }
    }

    unifiedData.transactions = validatedTransactions
    console.log(`  ✓ 验证并清理 ${validatedTransactions.length}/${existingData.transactions.length} 个 transactions`)
    if (invalidTypeCount > 0) {
      console.log(`  ⚠ 修复了 ${invalidTypeCount} 个无效的交易类型（已设置为 "SWAP"）`)
    }
  }

  // 包含 FeeData
  if (existingData.feeData && existingData.feeData.length > 0) {
    unifiedData.feeData = existingData.feeData
    console.log(`  ✓ 包含 ${unifiedData.feeData.length} 个 fee data entries`)
  }

  // 统一 feeData：localFeeData.json（独立数组）与 token 内嵌 feeData 双向同步
  unifyFeeData(unifiedData)
  unifyProtectionInfo(unifiedData)

  // 包含 Rewards
  if (existingData.rewards && Object.keys(existingData.rewards).length > 0) {
    // 验证和清理 rewards 数据，确保有必需的字段
    unifiedData.rewards = validateAndCleanRewards(existingData.rewards)
    const totalRewards = Object.values(unifiedData.rewards).reduce(
      (sum, ownerRewards) => sum + Object.keys(ownerRewards).length,
      0
    )
    console.log(`  ✓ 包含 ${totalRewards} 个 rewards entries`)
  }

  // 包含 Activities
  if (existingData.activities && existingData.activities.length > 0) {
    unifiedData.activities = existingData.activities
    console.log(`  ✓ 包含 ${unifiedData.activities.length} 个 activities`)
  }

  // 包含 TokenList（并规范化 logoURI）
  if (existingData.tokenlist) {
    // 规范化 tokenlist 中的 logoURI
    let normalizedLogoCount = 0
    if (existingData.tokenlist.tokens) {
      for (const token of existingData.tokenlist.tokens) {
        if (token.logoURI && token.chainId && token.address) {
          const normalizedLogoURI = normalizeLogoURI(token.logoURI, token.chainId, token.address)
          if (normalizedLogoURI) {
            token.logoURI = normalizedLogoURI
            normalizedLogoCount++
          }
        }
      }
    }
    unifiedData.tokenlist = existingData.tokenlist
      console.log(`  ✓ 包含 tokenlist: ${existingData.tokenlist.name} (${existingData.tokenlist.tokens.length} tokens)`)
      if (normalizedLogoCount > 0) {
        console.log(`  ✓ 规范化了 ${normalizedLogoCount} 个 logoURI 为完整 URI`)
      }
  }

  // 包含历史数据（historicalPrice、historicalTVL、historicalVolume、historicalProtocolStats）
  if (existingData.historical) {
    unifiedData.historical = existingData.historical
    console.log('  ✓ 包含历史数据')
  }

  // 包含稳定币数据源（stablecoins.json 顶层结构：metadata、stablecoinsByChain、tokens）
  if (existingData.stablecoins) {
    unifiedData.stablecoins = existingData.stablecoins
    console.log('  ✓ 包含 stablecoins 数据源')
  }

  // 包含补充数据源（v2-ethereum、volume-mainnet）
  if (existingData.v2EthereumSubgraphData) {
    unifiedData.v2EthereumSubgraphData = existingData.v2EthereumSubgraphData
    console.log('  ✓ 包含 v2EthereumSubgraphData')
  }
  if (existingData.volumeMainnetSubgraphData) {
    unifiedData.volumeMainnetSubgraphData = existingData.volumeMainnetSubgraphData
    console.log('  ✓ 包含 volumeMainnetSubgraphData')
  }
  if (existingData.crvusdMainnetSubgraphData) {
    unifiedData.crvusdMainnetSubgraphData = existingData.crvusdMainnetSubgraphData
    console.log('  ✓ 包含 crvusdMainnetSubgraphData')
  }

  console.log('📍 构建 poolIdToAddress（V2/V3 poolId → contract address）...')
  const existingPoolIdToAddress = loadExistingPoolIdToAddressFromUnifiedFile()
  const poolIdToAddress = buildPoolIdToAddressMapAllChains(validatedPools, {
    existingByChain: existingPoolIdToAddress,
  })
  if (Object.keys(poolIdToAddress).length > 0) {
    unifiedData.poolIdToAddress = poolIdToAddress
    const totalEntries = Object.values(poolIdToAddress).reduce((sum, m) => sum + Object.keys(m).length, 0)
    console.log(`  ✓ poolIdToAddress: ${Object.keys(poolIdToAddress).length} chains, ${totalEntries} entries`)
    for (const [chainId, map] of Object.entries(poolIdToAddress).sort(
      (a, b) => Number.parseInt(a[0], 10) - Number.parseInt(b[0], 10),
    )) {
      console.log(`    - chain ${chainId}: ${Object.keys(map).length} entries`)
    }
  } else {
    console.log('  ⚠ 未生成 poolIdToAddress（无可用 V2/V3 池）')
  }

  const chainAlignStats = alignChainFieldsFromChainIdInPlace(unifiedData, false)
  if (chainAlignStats.chainFieldFixes > 0) {
    console.log(`  ✓ 已按 chainId 对齐 chain 字段 ${chainAlignStats.chainFieldFixes} 处`)
  }
  if (chainAlignStats.unknownChainIdNodes > 0) {
    console.log(
      `  ⚠ ${chainAlignStats.unknownChainIdNodes} 个节点 chainId 不在前端 Universe（ALL_CHAIN_IDS）`,
    )
  }

  // 统计信息
  const dataSourceCount = [
    unifiedData.tokens.length > 0 ? 'tokens' : null,
    unifiedData.pools.length > 0 ? 'pools' : null,
    unifiedData.portfolios.length > 0 ? 'portfolios' : null,
    unifiedData.nfts && unifiedData.nfts.length > 0 ? 'NFTs' : null,
    unifiedData.transactions && unifiedData.transactions.length > 0 ? 'transactions' : null,
    unifiedData.feeData && unifiedData.feeData.length > 0 ? 'feeData' : null,
    unifiedData.rewards ? 'rewards' : null,
    unifiedData.activities && unifiedData.activities.length > 0 ? 'activities' : null,
    unifiedData.tokenlist ? 'tokenlist' : null,
    unifiedData.historical ? 'historical' : null,
    unifiedData.stablecoins ? 'stablecoins' : null,
    unifiedData.v2EthereumSubgraphData ? 'v2EthereumSubgraphData' : null,
    unifiedData.volumeMainnetSubgraphData ? 'volumeMainnetSubgraphData' : null,
    unifiedData.crvusdMainnetSubgraphData ? 'crvusdMainnetSubgraphData' : null,
    unifiedData.poolIdToAddress ? 'poolIdToAddress' : null,
  ].filter(Boolean).length

  console.log(`  ✓ 总计: ${unifiedData.tokens.length} tokens, ${unifiedData.pools.length} pools, ${unifiedData.portfolios.length} portfolios`)
  console.log(`  ✓ 包含 ${dataSourceCount} 个数据源类型`)
  console.log()

  // 4. 统计 token-logos 目录中的图片文件
  let tokenLogosCount = 0
  let tokenLogosPngCount = 0
  let tokenLogosSvgCount = 0
  if (fs.existsSync(TOKEN_LOGOS_DIR)) {
    try {
      const allFiles = fs.readdirSync(TOKEN_LOGOS_DIR, { recursive: true, withFileTypes: true })
      tokenLogosCount = allFiles.filter((file) => file.isFile()).length
      tokenLogosPngCount = allFiles.filter((file) => file.isFile() && file.name.endsWith('.png')).length
      tokenLogosSvgCount = allFiles.filter((file) => file.isFile() && file.name.endsWith('.svg')).length
    } catch (error) {
      // 如果读取失败，忽略错误
      if (process.env.VERBOSE_LOGS === 'true') {
        console.log(`  ⚠ 无法统计 token-logos 目录: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  // 5. 根据 dataSourceInterfaces.generated.ts 验证结构兼容性
  console.log('🔍 验证 dataSourceInterfaces.generated.ts 结构兼容性...')
  const interfaceValidation = validateAgainstGeneratedInterfaces(unifiedData)
  if (interfaceValidation.valid) {
    console.log('  ✓ TokenDataSourceGenerated / PoolDataSourceGenerated / PortfolioDataSourceGenerated 兼容性检查通过')
  } else {
    console.error('  ✗ 接口兼容性检查失败:')
    interfaceValidation.errors.slice(0, 10).forEach((e) => console.error(`    - ${e}`))
    if (interfaceValidation.errors.length > 10) {
      console.error(`    ... 还有 ${interfaceValidation.errors.length - 10} 个错误`)
    }
  }
  console.log()

  // 6. 结构校验以 dataSourceInterfaces.generated.ts（见上一步）为准；不再维护独立 JSON Schema 文件

  // 7. 保存统一数据源文件
  console.log('💾 保存统一数据源文件...')
  try {
    const jsonContent = JSON.stringify(unifiedData, null, 2)
    fs.writeFileSync(OUTPUT_FILE, jsonContent, 'utf-8')

    const fileSize = fs.statSync(OUTPUT_FILE).size
    const fileSizeMB = (fileSize / 1024 / 1024).toFixed(2)
    console.log(`  ✓ 成功保存到: ${path.relative(process.cwd(), OUTPUT_FILE)}`)
    console.log(`  ✓ 文件大小: ${fileSizeMB} MB`)
    console.log(`  ✓ Tokens: ${unifiedData.tokens.length}`)
    console.log(`  ✓ Pools: ${unifiedData.pools.length}`)
    if (unifiedData.poolIdToAddress) {
      const poolIdEntries = Object.values(unifiedData.poolIdToAddress).reduce(
        (sum, m) => sum + Object.keys(m).length,
        0,
      )
      console.log(
        `  ✓ poolIdToAddress: ${Object.keys(unifiedData.poolIdToAddress).length} chains, ${poolIdEntries} entries`,
      )
    }
    console.log(`  ✓ Portfolios: ${unifiedData.portfolios.length}`)
    if (unifiedData.nfts) {
      console.log(`  ✓ NFTs: ${unifiedData.nfts.length}`)
    }
    if (unifiedData.transactions) {
      console.log(`  ✓ Transactions: ${unifiedData.transactions.length}`)
    }
    if (unifiedData.feeData) {
      console.log(`  ✓ FeeData: ${unifiedData.feeData.length}`)
    }
    if (unifiedData.rewards) {
      const totalRewards = Object.values(unifiedData.rewards).reduce(
        (sum, ownerRewards) => sum + Object.keys(ownerRewards).length,
        0
      )
      console.log(`  ✓ Rewards: ${totalRewards} entries`)
    }
    if (unifiedData.activities) {
      console.log(`  ✓ Activities: ${unifiedData.activities.length}`)
    }
    if (unifiedData.tokenlist) {
      console.log(`  ✓ TokenList: ${unifiedData.tokenlist.tokens.length} tokens`)
    }
    if (unifiedData.historical) {
      const historicalTypes = [
        unifiedData.historical.tvl ? 'TVL' : null,
        unifiedData.historical.price ? 'Price' : null,
        unifiedData.historical.volume ? 'Volume' : null,
        unifiedData.historical.protocolStats ? 'ProtocolStats' : null,
      ].filter(Boolean)
      console.log(`  ✓ Historical: ${historicalTypes.join(', ')}`)
    }
    if (unifiedData.stablecoins) {
      console.log(`  ✓ Stablecoins: ${unifiedData.stablecoins.tokens?.length ?? 0} tokens`)
    }
    if (unifiedData.v2EthereumSubgraphData) {
      const keys = Object.keys(unifiedData.v2EthereumSubgraphData).filter((k) => !k.startsWith('_'))
      console.log(`  ✓ v2EthereumSubgraphData: ${keys.join(', ')}`)
    }
    if (unifiedData.volumeMainnetSubgraphData) {
      const keys = Object.keys(unifiedData.volumeMainnetSubgraphData).filter((k) => !k.startsWith('_'))
      console.log(`  ✓ volumeMainnetSubgraphData: ${keys.join(', ')}`)
    }
    if (unifiedData.crvusdMainnetSubgraphData) {
      const crvusdKeys = Object.keys(unifiedData.crvusdMainnetSubgraphData).filter((k) => !k.startsWith('_'))
      console.log(`  ✓ crvusdMainnetSubgraphData: ${crvusdKeys.join(', ')}`)
    }

    // 写回 historicalPrice.json（含从 tokens 回填的条目，供 getLocalHistoricalPrice / getTokenPriceHighLow 使用）
    if (mergedHistoricalPrice && typeof mergedHistoricalPrice === 'object' && Object.keys(mergedHistoricalPrice).length > 0) {
      try {
        fs.writeFileSync(
          DATA_SOURCE_FILES.historicalPrice,
          JSON.stringify(mergedHistoricalPrice, null, 2),
          'utf-8'
        )
        const chainCount = Object.keys(mergedHistoricalPrice).length
        const tokenCount = Object.values(mergedHistoricalPrice).reduce((sum, byAddr) => sum + Object.keys(byAddr).length, 0)
        console.log(`  ✓ 已写回 historicalPrice.json（${chainCount} 链, ${tokenCount} 个 token 价格序列）`)
      } catch (writeErr) {
        console.warn('  ⚠ 写回 historicalPrice.json 失败:', writeErr instanceof Error ? writeErr.message : writeErr)
      }
    }

    // 显示 token-logos 目录统计信息
    if (tokenLogosCount > 0) {
      console.log(`  ✓ Token Logos: ${tokenLogosCount} files (${tokenLogosPngCount} PNG, ${tokenLogosSvgCount} SVG)`)
    }
  } catch (error) {
    console.error(`  ✗ 保存失败:`, error instanceof Error ? error.message : String(error))
    process.exit(1)
  }

  console.log()
  console.log('='.repeat(80))
  console.log('✅ 数据源整合完成')
  console.log('='.repeat(80))
}

// 如果直接运行此脚本
if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('consolidateDataSource.ts') ||
  process.argv[1]?.endsWith('consolidateDataSource.js')
) {
  consolidateDataSource().catch((error) => {
    console.error('❌ 脚本执行失败:', error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
}

export { consolidateDataSource }
