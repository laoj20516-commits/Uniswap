/**
 * 根据 tokenlist.json 和 localTokens.json 自动生成 localFeeData.json
 *
 * 脚本会：
 * 1. 从 localTokens.json 提取所有代币（优先，因为数据更完整）
 * 2. 从 tokenlist.json 提取代币（作为补充）
 * 3. 如果代币已有 feeData，使用它；否则使用默认值
 * 4. 统一处理原生代币地址（转换为前端格式）
 * 5. 生成完整的 localFeeData.json
 *
 * 数据类型：
 * - 生成的数据结构符合 LocalFeeDataSource 接口（server/src/types/dataSource.types.ts）
 * - LocalFeeDataSource 扩展了 FeeData 接口，包含额外的 chain, chainId, address, id 字段
 * - sellFeeBps 和 buyFeeBps 转换为 string | null（符合 FeeData 接口定义）
 *
 * 特性：
 * - ✅ 统一的数据源文件路径（使用 DATA_SOURCE_FILES，不再硬编码文件路径）
 * - ✅ 统一的链验证（使用 validateChainFromChainIdSafe，与 validation.ts 保持一致）
 * - ✅ 统一的链支持检查（使用 isSupportedChainForLocalData，排除不支持的链）
 * - ✅ 统一的原生代币地址处理（使用 isNativeTokenAddress 和 getFrontendNativeAddress）
 * - ✅ 统一的日志系统（使用 logger）
 * - ✅ 数据验证（确保生成的 FeeData 符合接口定义）
 * - ✅ 详细的错误处理和统计信息
 * - ✅ 使用 TypeScript 类型定义（LocalFeeDataSource）
 *
 * 参考实现：
 * - consolidateDataSource.ts: DATA_SOURCE_FILES 数据源文件路径配置、链验证
 * - validation.ts: validateChainFromChainIdSafe、isSupportedChainForLocalData
 * - generateLocalTransactionsData.ts: 原生代币处理、链映射、类型使用
 * - generateHistoricalPriceData.ts: 原生代币处理、链映射、类型使用
 * - generateLocalPoolsData.ts: 原生代币处理、链映射、类型使用
 * - dataSource.types.ts: LocalFeeDataSource 类型定义
 *
 * Usage:
 *   node server/scripts/generateLocalFeeData.js
 *   node server/scripts/generateLocalFeeData.js --only-with-fees
 */

import fs from 'fs'
import { isTestnetChainId } from '../src/graphql/client.js'
import {
  getFrontendNativeAddress,
  isNativeTokenAddress,
  isSupportedChainForLocalData,
  validateChainFromChainIdSafe,
} from '../src/graphql/utils/validation.js'
import { Chain } from '../src/types/graphql.js'
import { getLogger } from '../src/utils/logger.js'

// ✅ 使用统一的数据源文件路径配置（从 consolidateDataSource.ts 导入）
// 确保与系统其他部分使用相同的文件路径定义
// 参考: server/src/scripts/consolidateDataSource.ts 中的 DATA_SOURCE_FILES
import { DATA_SOURCE_FILES } from '../src/scripts/consolidateDataSource.js'

// 文件路径（使用统一的数据源文件路径配置）
const LOCAL_TOKENS_PATH = DATA_SOURCE_FILES.tokens
const TOKENLIST_PATH = DATA_SOURCE_FILES.tokenlist
const LOCAL_FEEDATA_PATH = DATA_SOURCE_FILES.feeData

// ✅ 使用统一的 CHAIN_ID_TO_CHAIN 映射（从 client.ts 导入）
// 不再需要硬编码映射，确保与系统其他部分完全一致
// 参考: server/src/graphql/client.ts 中的 CHAIN_ID_TO_CHAIN 定义

/**
 * 已知的测试网和已废弃链的 chainId 到链名称映射
 * 用于在日志中显示更友好的链名称信息
 *
 * 参考：
 * - syncFromSubgraphToUnified.ts: getChainId 函数中的映射
 * - 这些链不在 CHAIN_ID_TO_CHAIN 映射中（因为它们是测试网或已废弃）
 *
 * ChainId 映射：
 * - 3: Ropsten (已废弃的测试网)
 * - 4: Rinkeby (已废弃的测试网)
 * - 5: Goerli (已废弃的测试网)
 * - 42: Kovan (已废弃的测试网)
 * - 80001: Polygon Mumbai (测试网)
 * - 11155111: Ethereum Sepolia (测试网)
 * - 421614: Arbitrum Sepolia (测试网)
 * - 84532: Base Sepolia (测试网)
 * - 1320: Astrochain Sepolia (测试网)
 * - 10143: Monad Testnet (legacy)
 * - 143: Monad mainnet
 */
const KNOWN_CHAIN_NAMES = {
  // 已废弃的测试网
  3: 'Ropsten (已废弃)',
  4: 'Rinkeby (已废弃)',
  5: 'Goerli (已废弃)',
  42: 'Kovan (已废弃)',
  // 当前测试网
  80001: 'Polygon Mumbai (测试网)',
  11155111: 'Ethereum Sepolia (测试网)',
  421614: 'Arbitrum Sepolia (测试网)',
  84532: 'Base Sepolia (测试网)',
  1320: 'Astrochain Sepolia (测试网)',
  10143: 'Monad Testnet (测试网)',
  // 主网 / 特殊
  143: 'Monad',
  97: 'BNB Testnet (测试网)',
  43113: 'Avalanche Fuji (测试网)',
  44787: 'Celo Alfajores (测试网)',
}

/**
 * 根据 chainId 获取链的友好名称（用于日志显示）
 *
 * @param {number} chainId - 链 ID
 * @returns {string} - 链的友好名称
 */
function getChainNameForLogging(chainId) {
  return KNOWN_CHAIN_NAMES[chainId] || `chainId: ${chainId}`
}

/**
 * 根据 chainId 获取 Chain 名称（安全版本）
 * 使用统一的 validateChainFromChainIdSafe 函数（从 validation.ts 导入），确保与系统其他部分完全一致
 *
 * 参考实现：
 * - consolidateDataSource.ts: 使用 validateChainFromChainIdSafe
 * - generateLocalTransactionsData.ts: 使用 CHAIN_ID_TO_CHAIN
 * - generateHistoricalPriceData.ts: 使用 getChainId 反向查找
 * - generateLocalPoolsData.ts: 使用 CHAIN_ID_TO_CHAIN
 *
 * @param {number} chainId - 链 ID
 * @returns {Chain | null} - 链名称，如果无效则返回 null
 */
function getChainFromChainId(chainId) {
  // ✅ 使用统一的 validateChainFromChainIdSafe 函数（从 validation.ts 导入）
  // 这个函数会：
  // 1. 验证 chainId 是否有效
  // 2. 从 CHAIN_ID_TO_CHAIN 映射中查找对应的 Chain
  // 3. 验证 Chain 枚举值是否有效
  // 4. 如果失败，返回 null 而不是抛出异常（安全版本）
  const chain = validateChainFromChainIdSafe(chainId, 'chainId')

  if (chain) {
    return chain
  }

  // 如果验证失败，记录日志（显示友好的链名称）
  const chainName = getChainNameForLogging(chainId)
  if (isTestnetChainId(chainId)) {
    getLogger().debug(`测试网 ${chainName} 不在支持的链列表中，跳过`)
  } else {
    getLogger().debug(`未知链 ${chainName} 不在支持的链列表中，跳过`)
  }
  return null
}

/**
 * 从 localTokens.json 提取代币信息
 */
function extractTokensFromLocalTokens() {
  try {
    if (!fs.existsSync(LOCAL_TOKENS_PATH)) {
      getLogger().warn('localTokens.json 不存在，跳过')
      return []
    }

    const content = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    const tokens = JSON.parse(content)

    if (!Array.isArray(tokens)) {
      getLogger().warn('localTokens.json 不是数组格式，跳过')
      return []
    }

    getLogger().info(`从 localTokens.json 读取 ${tokens.length} 个代币`)
    return tokens
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error(`读取 localTokens.json 失败: ${errorMessage}`)
    if (error instanceof Error && error.stack) {
      getLogger().debug(`错误堆栈: ${error.stack.split('\n').slice(0, 3).join('\n')}`)
    }
    return []
  }
}

/**
 * 从 tokenlist.json 提取代币信息
 */
function extractTokensFromTokenList() {
  try {
    if (!fs.existsSync(TOKENLIST_PATH)) {
      getLogger().warn('tokenlist.json 不存在，跳过')
      return []
    }

    const content = fs.readFileSync(TOKENLIST_PATH, 'utf-8')
    const data = JSON.parse(content)

    // tokenlist.json 可能是 { tokens: [...] } 或直接是数组
    const tokens = Array.isArray(data) ? data : data.tokens || []

    if (!Array.isArray(tokens) || tokens.length === 0) {
      getLogger().warn('tokenlist.json 中没有找到代币数组，跳过')
      return []
    }

    getLogger().info(`从 tokenlist.json 读取 ${tokens.length} 个代币`)
    return tokens
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error(`读取 tokenlist.json 失败: ${errorMessage}`)
    if (error instanceof Error && error.stack) {
      getLogger().debug(`错误堆栈: ${error.stack.split('\n').slice(0, 3).join('\n')}`)
    }
    return []
  }
}

/**
 * 验证 LocalFeeDataSource 对象
 *
 * 符合 LocalFeeDataSource 接口定义（server/src/types/dataSource.types.ts）
 * LocalFeeDataSource 扩展了 FeeData，包含额外的 chain, chainId, address, id 字段
 *
 * @param {LocalFeeDataSource} feeData - 要验证的费用数据对象
 * @returns {boolean} - 如果对象符合 LocalFeeDataSource 接口则返回 true
 */
function validateFeeData(feeData) {
  if (!feeData) return false

  // 必需字段：chain, chainId, address, id（LocalFeeDataSource 特有）
  if (!feeData.chain || typeof feeData.chain !== 'string') return false
  if (!feeData.chainId || typeof feeData.chainId !== 'number') return false
  if (!feeData.address || typeof feeData.address !== 'string') return false
  if (!feeData.id || typeof feeData.id !== 'string') return false

  // FeeData 字段验证（可选字段，但类型必须正确）
  // sellFeeBps 和 buyFeeBps 应该是 string | null
  if (
    feeData.sellFeeBps !== null &&
    feeData.sellFeeBps !== undefined &&
    typeof feeData.sellFeeBps !== 'string'
  ) {
    return false
  }
  if (
    feeData.buyFeeBps !== null &&
    feeData.buyFeeBps !== undefined &&
    typeof feeData.buyFeeBps !== 'string'
  ) {
    return false
  }
  // feeTakenOnTransfer, externalTransferFailed, sellReverted 应该是 boolean | null
  if (
    feeData.feeTakenOnTransfer !== null &&
    feeData.feeTakenOnTransfer !== undefined &&
    typeof feeData.feeTakenOnTransfer !== 'boolean'
  ) {
    return false
  }
  if (
    feeData.externalTransferFailed !== null &&
    feeData.externalTransferFailed !== undefined &&
    typeof feeData.externalTransferFailed !== 'boolean'
  ) {
    return false
  }
  if (
    feeData.sellReverted !== null &&
    feeData.sellReverted !== undefined &&
    typeof feeData.sellReverted !== 'boolean'
  ) {
    return false
  }

  return true
}

/**
 * 将代币转换为 LocalFeeDataSource 格式
 *
 * 符合 LocalFeeDataSource 接口定义（server/src/types/dataSource.types.ts）
 * LocalFeeDataSource 扩展了 FeeData，包含额外的 chain, chainId, address, id 字段
 *
 * @param {any} token - 源代币对象（来自 localTokens.json 或 tokenlist.json）
 * @param {string} source - 数据来源（'localTokens' 或 'tokenlist'）
 * @returns {LocalFeeDataSource | null} - 转换后的费用数据对象，如果转换失败则返回 null
 */
function tokenToFeeData(token, source = 'localTokens') {
  try {
    // 提取基本信息
    const chainId = token.chainId || (token.chain ? parseInt(token.chain) : null)
    let address = token.address || token.tokenAddress
    let chain = token.chain || (chainId ? getChainFromChainId(chainId) : null)

    if (!chainId || !address) {
      getLogger().debug(`跳过无效代币: chainId=${chainId}, address=${address}`)
      return null
    }

    // 验证 chainId 是否为有效数字
    if (isNaN(chainId) || chainId <= 0) {
      getLogger().debug(`跳过无效 chainId: ${chainId}`)
      return null
    }

    // 确保 chain 名称正确（从 chainId 获取，如果 token.chain 不存在或无效）
    // ✅ 使用统一的验证函数，确保链名称有效
    if (!chain || chain === Chain.UnknownChain) {
      chain = getChainFromChainId(chainId)
      if (!chain || chain === Chain.UnknownChain) {
        getLogger().debug(`无法确定链名称: chainId=${chainId}`)
        return null
      }
    }

    // ✅ 检查链是否支持本地数据（排除 UNKNOWN_CHAIN 和 SOLANA）
    // 参考: validation.ts 中的 isSupportedChainForLocalData
    if (!isSupportedChainForLocalData(chain)) {
      getLogger().debug(`链 ${chain} (chainId: ${chainId}) 不支持本地数据查询，跳过`)
      return null
    }

    // ✅ 统一处理原生代币地址（参考 generateLocalTransactionsData.ts 和 generateHistoricalPriceData.ts）
    // 检查是否是原生代币，如果是则转换为前端格式
    const isNative = chain ? isNativeTokenAddress(address, chain) : false
    if (isNative && chain) {
      address = getFrontendNativeAddress(chain)
      getLogger().debug(`检测到原生代币，转换为前端格式: ${address} (chain: ${chain})`)
    }

    // ✅ 统一地址格式：转换为小写（Solana 地址保持原样，但这里 FeeData 通常不涉及 Solana）
    // 注意：Solana 地址是大小写敏感的，但 FeeData 通常只用于 EVM 链
    const normalizedAddress = address.toLowerCase()

    // 构建 id（使用规范化后的地址）
    const id = token.id || `${chainId}:${normalizedAddress}`

    // 提取 feeData / protectionInfo（Blockaid enrich 写入 localFeeData / localTokens）
    const feeData = token.feeData || token.project?.tokens?.[0]?.feeData || token.fee || {}
    const protectionInfo =
      token.protectionInfo || token.project?.tokens?.[0]?.protectionInfo || undefined

    // 构建 FeeData 对象
    // 确保所有字段都包含，以匹配 FeeData 接口定义
    const feeDataEntry = {
      chain,
      chainId,
      address: normalizedAddress,
      id,
      // 如果原始数据中没有费用信息，设置为 null（而不是 undefined），以匹配接口定义
      // 接口定义：sellFeeBps?: string | null
      sellFeeBps:
        feeData.sellFeeBps !== undefined && feeData.sellFeeBps !== null && feeData.sellFeeBps !== ''
          ? String(feeData.sellFeeBps)
          : null,
      buyFeeBps:
        feeData.buyFeeBps !== undefined && feeData.buyFeeBps !== null && feeData.buyFeeBps !== ''
          ? String(feeData.buyFeeBps)
          : null,
      // 接口定义：feeTakenOnTransfer?: boolean | null
      // 如果原始数据中没有值，设置为 null（而不是 false），以匹配接口定义和 feeDataService.ts 的处理逻辑
      feeTakenOnTransfer:
        feeData.feeTakenOnTransfer !== undefined ? feeData.feeTakenOnTransfer : null,
      // 接口定义：externalTransferFailed?: boolean | null
      externalTransferFailed:
        feeData.externalTransferFailed !== undefined ? feeData.externalTransferFailed : null,
      // 接口定义：sellReverted?: boolean | null
      sellReverted: feeData.sellReverted !== undefined ? feeData.sellReverted : null,
      // 接口定义：__typename?: typeof GraphQLTypename.FeeData
      // 注意：GraphQL Schema (server/src/graphql/schema.ts:431) 定义 FeeData 类型
      // 实际 JSON 文件中可能使用 "FeeDataStructure"，但类型定义应使用 GraphQLTypename.FeeData
      __typename: 'FeeData', // 对应 GraphQLTypename.FeeData
      ...(protectionInfo ? { protectionInfo } : {}),
      _source: source, // 用于调试，生成后可以删除
    }

    // 验证生成的 FeeData
    if (!validateFeeData(feeDataEntry)) {
      getLogger().warn(`生成的 FeeData 验证失败: chainId=${chainId}, address=${address}`)
      return null
    }

    return feeDataEntry
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().debug(`转换代币到 FeeData 失败: ${errorMessage}`)
    return null
  }
}

/**
 * 生成 localFeeData.json
 * @param {boolean} onlyWithFees - 如果为 true，只生成有非零费用的代币；如果为 false，生成所有代币（默认）
 */
function generateLocalFeeData(onlyWithFees = false) {
  getLogger().info('开始生成 localFeeData.json...')
  if (onlyWithFees) {
    getLogger().info('模式：只生成有非零费用的代币')
  } else {
    getLogger().info('模式：生成所有代币（包括费用为 0 的）')
  }

  // 1. 从 localTokens.json 提取代币（优先）
  const localTokens = extractTokensFromLocalTokens()
  const feeDataMap = new Map()

  // 处理 localTokens.json 中的代币
  let processedCount = 0
  let skippedCount = 0
  for (const token of localTokens) {
    processedCount++
    const feeData = tokenToFeeData(token, 'localTokens')
    if (feeData) {
      const key = `${feeData.chainId}:${feeData.address}`
      if (!feeDataMap.has(key)) {
        feeDataMap.set(key, feeData)
      } else {
        skippedCount++
      }
    } else {
      skippedCount++
    }
  }
  getLogger().debug(`处理了 ${processedCount} 个代币，跳过 ${skippedCount} 个无效或重复项`)

  getLogger().info(`从 localTokens.json 生成了 ${feeDataMap.size} 个 FeeData 条目`)

  // 2. 从 tokenlist.json 提取代币（补充）
  const tokenListTokens = extractTokensFromTokenList()
  let addedFromTokenList = 0
  let skippedFromTokenList = 0

  for (const token of tokenListTokens) {
    const feeData = tokenToFeeData(token, 'tokenlist')
    if (feeData) {
      const key = `${feeData.chainId}:${feeData.address}`
      if (!feeDataMap.has(key)) {
        feeDataMap.set(key, feeData)
        addedFromTokenList++
      } else {
        skippedFromTokenList++
      }
    }
  }

  getLogger().info(
    `从 tokenlist.json 补充了 ${addedFromTokenList} 个 FeeData 条目（跳过 ${skippedFromTokenList} 个重复项）`,
  )

  // 3. 转换为数组并过滤（如果只生成有费用的代币）
  let feeDataArray = Array.from(feeDataMap.values()).map((entry) => {
    // 移除 _source 字段，确保所有必需字段都存在
    const cleaned = { ...entry }
    delete cleaned._source
    // 确保所有 FeeData 接口字段都存在（即使为 null）
    // 与 GraphQL Schema (schema.ts:431) 和 LocalFeeDataSource 类型定义保持一致
    if (!('sellFeeBps' in cleaned)) cleaned.sellFeeBps = null
    if (!('buyFeeBps' in cleaned)) cleaned.buyFeeBps = null
    // 注意：根据 schema.ts，这些字段是 Boolean 类型（可以是 null）
    // 如果字段不存在，应设置为 null 而不是 false，以匹配类型定义
    if (!('feeTakenOnTransfer' in cleaned)) cleaned.feeTakenOnTransfer = null
    if (!('externalTransferFailed' in cleaned)) cleaned.externalTransferFailed = null
    if (!('sellReverted' in cleaned)) cleaned.sellReverted = null
    if (!('__typename' in cleaned)) cleaned.__typename = 'FeeData'
    return cleaned
  })

  // 如果只生成有费用的代币，过滤掉费用为 0 或 null 的
  if (onlyWithFees) {
    const beforeFilter = feeDataArray.length
    feeDataArray = feeDataArray.filter((fd) => {
      const hasSellFee =
        fd.sellFeeBps !== null &&
        fd.sellFeeBps !== undefined &&
        fd.sellFeeBps !== '0' &&
        fd.sellFeeBps !== ''
      const hasBuyFee =
        fd.buyFeeBps !== null &&
        fd.buyFeeBps !== undefined &&
        fd.buyFeeBps !== '0' &&
        fd.buyFeeBps !== ''
      return hasSellFee || hasBuyFee
    })
    getLogger().info(`过滤后保留 ${feeDataArray.length} 个有费用的代币（过滤前: ${beforeFilter}）`)
  }

  // 排序
  feeDataArray.sort((a, b) => {
    // 按 chainId 和 address 排序
    if (a.chainId !== b.chainId) {
      return a.chainId - b.chainId
    }
    return a.address.localeCompare(b.address)
  })

  // 4. 写入文件
  try {
    fs.writeFileSync(LOCAL_FEEDATA_PATH, JSON.stringify(feeDataArray, null, 2), 'utf-8')

    getLogger().info('成功生成 localFeeData.json')
    getLogger().info('\n=== 统计信息 ===')
    getLogger().info(`总条目数: ${feeDataArray.length}`)
    getLogger().info(`来自 localTokens.json: ${feeDataMap.size - addedFromTokenList}`)
    getLogger().info(`来自 tokenlist.json: ${addedFromTokenList}`)

    // 统计有非零费用的代币
    const withFees = feeDataArray.filter((fd) => {
      const hasSellFee =
        fd.sellFeeBps !== null &&
        fd.sellFeeBps !== undefined &&
        fd.sellFeeBps !== '0' &&
        fd.sellFeeBps !== ''
      const hasBuyFee =
        fd.buyFeeBps !== null &&
        fd.buyFeeBps !== undefined &&
        fd.buyFeeBps !== '0' &&
        fd.buyFeeBps !== ''
      return hasSellFee || hasBuyFee
    })
    getLogger().info(`有费用设置的代币: ${withFees.length}`)
    getLogger().info(`无费用设置的代币: ${feeDataArray.length - withFees.length}`)

    // 统计各链的条目数
    const chainStats = {}
    feeDataArray.forEach((fd) => {
      chainStats[fd.chain] = (chainStats[fd.chain] || 0) + 1
    })
    getLogger().info('\n各链的条目数:')
    Object.entries(chainStats)
      .sort((a, b) => b[1] - a[1])
      .forEach(([chain, count]) => {
        getLogger().info(`  ${chain}: ${count}`)
      })

    getLogger().info(`\n文件已保存到: ${LOCAL_FEEDATA_PATH}`)
    getLogger().info('==================\n')
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error(`写入 localFeeData.json 失败: ${errorMessage}`)
    if (error instanceof Error && error.stack) {
      getLogger().debug(`错误堆栈: ${error.stack.split('\n').slice(0, 5).join('\n')}`)
    }
    process.exit(1)
  }
}

// 运行脚本
// 可以通过命令行参数控制：node generateLocalFeeData.js --only-with-fees
const args = process.argv.slice(2)
const onlyWithFees = args.includes('--only-with-fees') || args.includes('-f')

generateLocalFeeData(onlyWithFees)

export { generateLocalFeeData }
