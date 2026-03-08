/**
 * 从生产环境同步真实的费用数据到 localFeeData.json
 *
 * 使用方法: tsx server/scripts/syncFeeDataFromProduction.mjs
 * 或: node --loader ts-node/esm server/scripts/syncFeeDataFromProduction.mjs
 *
 * 脚本会：
 * 1. 从 Subgraph 查询真实的费用数据
 * 2. 从外部 API（如果配置了）获取费用数据
 * 3. 更新 localFeeData.json，使用实际的生产环境数据，而不是默认的 0
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import axios from 'axios'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 文件路径
const WEB_DATA_DIR = path.resolve(__dirname, '../src/web')
const LOCAL_FEEDATA_PATH = path.join(WEB_DATA_DIR, 'localFeeData.json')

// 配置（可通过命令行参数覆盖）
const args = process.argv.slice(2)
const MAX_TOKENS = args.includes('--max') ? parseInt(args[args.indexOf('--max') + 1]) || 100 : Infinity
const BATCH_SIZE = args.includes('--batch-size') ? parseInt(args[args.indexOf('--batch-size') + 1]) || 10 : 10
const DELAY_BETWEEN_BATCHES = args.includes('--delay') ? parseInt(args[args.indexOf('--delay') + 1]) || 1000 : 1000
const SKIP_WITH_FEES = args.includes('--skip-with-fees') // 跳过已有非零费用的代币
const CHAIN_FILTER = args.includes('--chain') ? args[args.indexOf('--chain') + 1] : null // 只处理特定链

const EXTERNAL_API_TIMEOUT = 5000 // 5 seconds

// 外部 API 配置
const EXTERNAL_API_ENABLED = process.env.FEEDATA_EXTERNAL_API_ENABLED !== 'false'
const EXTERNAL_API_URL = process.env.FEEDATA_EXTERNAL_API_URL
const EXTERNAL_API_KEY = process.env.FEEDATA_EXTERNAL_API_KEY

/**
 * 从外部 API 获取费用数据
 */
async function fetchFeeDataFromExternalAPI(chainId, tokenAddress) {
  if (!EXTERNAL_API_ENABLED || !EXTERNAL_API_URL) {
    return null
  }

  try {
    const response = await Promise.race([
      axios.get(EXTERNAL_API_URL, {
        params: {
          chain: chainId,
          token: tokenAddress.toLowerCase(),
        },
        headers: EXTERNAL_API_KEY
          ? {
              Authorization: `Bearer ${EXTERNAL_API_KEY}`,
              'Content-Type': 'application/json',
            }
          : {
              'Content-Type': 'application/json',
            },
        timeout: EXTERNAL_API_TIMEOUT,
        validateStatus: (status) => status >= 200 && status < 500,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('External API timeout')), EXTERNAL_API_TIMEOUT)
      ),
    ])

    if (response.status === 200 && response.data) {
      const data = response.data
      return {
        sellFeeBps: data.sellFeeBps !== undefined && data.sellFeeBps !== null ? String(data.sellFeeBps) : undefined,
        buyFeeBps: data.buyFeeBps !== undefined && data.buyFeeBps !== null ? String(data.buyFeeBps) : undefined,
        feeTakenOnTransfer: data.feeTakenOnTransfer ?? undefined,
        externalTransferFailed: data.externalTransferFailed ?? undefined,
        sellReverted: data.sellReverted ?? undefined,
      }
    }
  } catch (error) {
    // 静默失败，继续尝试 Subgraph
  }

  return null
}

/**
 * 从 Subgraph 获取费用数据
 */
async function fetchFeeDataFromSubgraph(chain, tokenAddress) {
  try {
    // 动态导入 TypeScript 模块
    const { createChainApolloClient } = await import('../src/graphql/client.js')
    const { GET_TOKEN_FEEDATA_QUERY } = await import('../src/graphql/queries/tokenQueries.js')

    const chainClient = createChainApolloClient(chain)
    const lowerAddress = tokenAddress.toLowerCase()

    const result = await chainClient.query({
      query: GET_TOKEN_FEEDATA_QUERY,
      variables: { tokenId: lowerAddress },
      fetchPolicy: 'network-only',
    })

    const feeData = result.data?.feeData

    if (!feeData) {
      return null
    }

    return {
      sellFeeBps: feeData.sellFeeBps?.toString() || undefined,
      buyFeeBps: feeData.buyFeeBps?.toString() || undefined,
      feeTakenOnTransfer: feeData.feeTakenOnTransfer ?? undefined,
      externalTransferFailed: feeData.externalTransferFailed ?? undefined,
      sellReverted: feeData.sellReverted ?? undefined,
    }
  } catch (error) {
    // 如果 Subgraph 没有 FeeData 实体，这是正常的
    const errorMessage = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
    if (
      errorMessage.includes('cannot query field "feeData"') ||
      errorMessage.includes('unknown type') ||
      errorMessage.includes('field "feeData" not found')
    ) {
      return null
    }
  }

  return null
}

/**
 * 获取代币的费用数据（优先外部 API，然后 Subgraph）
 */
async function getTokenFeeData(chain, chainId, tokenAddress) {
  // 1. 先尝试外部 API
  if (EXTERNAL_API_ENABLED && EXTERNAL_API_URL) {
    const externalData = await fetchFeeDataFromExternalAPI(chainId, tokenAddress)
    if (externalData) {
      // 验证是否有有效数据
      if (
        (externalData.sellFeeBps && externalData.sellFeeBps !== '0') ||
        (externalData.buyFeeBps && externalData.buyFeeBps !== '0') ||
        externalData.feeTakenOnTransfer ||
        externalData.externalTransferFailed ||
        externalData.sellReverted
      ) {
        return { ...externalData, source: 'external' }
      }
    }
  }

  // 2. 尝试 Subgraph
  const subgraphData = await fetchFeeDataFromSubgraph(chain, tokenAddress)
  if (subgraphData) {
    // 验证是否有有效数据
    if (
      (subgraphData.sellFeeBps && subgraphData.sellFeeBps !== '0') ||
      (subgraphData.buyFeeBps && subgraphData.buyFeeBps !== '0') ||
      subgraphData.feeTakenOnTransfer ||
      subgraphData.externalTransferFailed ||
      subgraphData.sellReverted
    ) {
      return { ...subgraphData, source: 'subgraph' }
    }
  }

  return null
}

/**
 * 延迟函数
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 从生产环境同步费用数据
 */
async function syncFeeDataFromProduction() {
  console.log('🚀 开始从生产环境同步费用数据...\n')

  // 读取现有的 localFeeData.json
  let existingFeeData = []
  if (fs.existsSync(LOCAL_FEEDATA_PATH)) {
    try {
      const content = fs.readFileSync(LOCAL_FEEDATA_PATH, 'utf-8')
      existingFeeData = JSON.parse(content)
      console.log(`✅ 读取现有 localFeeData.json: ${existingFeeData.length} 个条目\n`)
    } catch (error) {
      console.error('❌ 读取 localFeeData.json 失败:', error.message)
      return
    }
  }

  // 如果没有现有数据，提示先运行生成脚本
  if (existingFeeData.length === 0) {
    console.log('⚠️  localFeeData.json 为空，请先运行: node server/scripts/generateLocalFeeData.js')
    return
  }

  // 创建映射以便快速查找
  const feeDataMap = new Map()
  existingFeeData.forEach((item) => {
    const key = `${item.chainId}:${item.address}`
    feeDataMap.set(key, item)
  })

  // 过滤代币
  let tokensToProcess = Array.from(feeDataMap.values())

  // 按链过滤
  if (CHAIN_FILTER) {
    tokensToProcess = tokensToProcess.filter(t => t.chain === CHAIN_FILTER.toUpperCase())
    console.log(`🔍 过滤链: ${CHAIN_FILTER.toUpperCase()}, 剩余 ${tokensToProcess.length} 个代币\n`)
  }

  // 跳过已有非零费用的代币
  if (SKIP_WITH_FEES) {
    const before = tokensToProcess.length
    tokensToProcess = tokensToProcess.filter(t =>
      (!t.sellFeeBps || t.sellFeeBps === '0') && (!t.buyFeeBps || t.buyFeeBps === '0')
    )
    console.log(`⏭️  跳过已有费用的代币: ${before - tokensToProcess.length} 个，剩余 ${tokensToProcess.length} 个\n`)
  }

  // 限制处理数量
  if (MAX_TOKENS < Infinity) {
    tokensToProcess = tokensToProcess.slice(0, MAX_TOKENS)
    console.log(`📊 限制处理数量: ${MAX_TOKENS} 个代币\n`)
  }

  console.log(`📊 准备同步 ${tokensToProcess.length} 个代币的费用数据\n`)
  console.log(`配置信息:`)
  console.log(`  - 外部 API: ${EXTERNAL_API_ENABLED && EXTERNAL_API_URL ? '已启用' : '未配置'}`)
  console.log(`  - Subgraph: 已启用`)
  console.log(`  - 批次大小: ${BATCH_SIZE}`)
  console.log(`  - 批次延迟: ${DELAY_BETWEEN_BATCHES}ms`)
  console.log(`  - 最大处理数: ${MAX_TOKENS === Infinity ? '无限制' : MAX_TOKENS}`)
  console.log(`  - 跳过已有费用: ${SKIP_WITH_FEES ? '是' : '否'}`)
  console.log(`  - 链过滤: ${CHAIN_FILTER || '无'}\n`)

  let updatedCount = 0
  let foundCount = 0
  let errorCount = 0
  let skippedCount = 0

  // 分批处理
  const batches = []
  for (let i = 0; i < tokensToProcess.length; i += BATCH_SIZE) {
    batches.push(tokensToProcess.slice(i, i + BATCH_SIZE))
  }

  console.log(`📦 共 ${batches.length} 个批次，开始处理...\n`)

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
    const batch = batches[batchIndex]
    const progress = ((batchIndex + 1) / batches.length * 100).toFixed(1)
    console.log(`[${progress}%] 处理批次 ${batchIndex + 1}/${batches.length} (${batch.length} 个代币)...`)

    const promises = batch.map(async (token) => {
      try {
        const chain = token.chain
        const chainId = token.chainId
        const address = token.address

        // 获取生产环境的费用数据
        const productionData = await getTokenFeeData(chain, chainId, address)

        if (productionData) {
          const { source, ...feeData } = productionData
          foundCount++

          // 检查是否有实际的变化
          const hasChange =
            (feeData.sellFeeBps && feeData.sellFeeBps !== (token.sellFeeBps || '0')) ||
            (feeData.buyFeeBps && feeData.buyFeeBps !== (token.buyFeeBps || '0')) ||
            (feeData.feeTakenOnTransfer !== undefined && feeData.feeTakenOnTransfer !== token.feeTakenOnTransfer) ||
            (feeData.externalTransferFailed !== undefined &&
              feeData.externalTransferFailed !== token.externalTransferFailed) ||
            (feeData.sellReverted !== undefined && feeData.sellReverted !== token.sellReverted)

          if (hasChange) {
            // 更新费用数据（使用生产环境的实际值）
            Object.assign(token, {
              sellFeeBps: feeData.sellFeeBps || token.sellFeeBps || '0',
              buyFeeBps: feeData.buyFeeBps || token.buyFeeBps || '0',
              feeTakenOnTransfer: feeData.feeTakenOnTransfer ?? token.feeTakenOnTransfer ?? false,
              externalTransferFailed: feeData.externalTransferFailed ?? token.externalTransferFailed ?? false,
              sellReverted: feeData.sellReverted ?? token.sellReverted ?? false,
            })
            updatedCount++
            return { token, updated: true, source }
          } else {
            skippedCount++
            return { token, updated: false, skipped: true }
          }
        }

        return { token, updated: false }
      } catch (error) {
        errorCount++
        console.error(`  ❌ 处理代币 ${token.address} 失败:`, error.message)
        return { token, updated: false, error: error.message }
      }
    })

    await Promise.all(promises)

    // 批次之间的延迟，避免过载
    if (batchIndex < batches.length - 1) {
      await delay(DELAY_BETWEEN_BATCHES)
    }
  }

  // 保存更新后的数据
  const updatedFeeData = Array.from(feeDataMap.values()).sort((a, b) => {
    if (a.chainId !== b.chainId) {
      return a.chainId - b.chainId
    }
    return a.address.localeCompare(b.address)
  })

  try {
    fs.writeFileSync(LOCAL_FEEDATA_PATH, JSON.stringify(updatedFeeData, null, 2), 'utf-8')

    console.log(`\n✅ 同步完成！`)
    console.log(`📊 统计信息:`)
    console.log(`   - 处理代币数: ${tokensToProcess.length}`)
    console.log(`   - 找到费用数据: ${foundCount}`)
    console.log(`   - 更新数量: ${updatedCount}`)
    console.log(`   - 跳过数量: ${skippedCount}`)
    console.log(`   - 错误数量: ${errorCount}`)
    console.log(`   - 无数据: ${tokensToProcess.length - foundCount - errorCount}`)

    // 统计有非零费用的代币
    const withFees = updatedFeeData.filter(
      (fd) => (fd.sellFeeBps && fd.sellFeeBps !== '0') || (fd.buyFeeBps && fd.buyFeeBps !== '0')
    )
    console.log(`   - 有非零费用的代币: ${withFees.length}`)

    console.log(`\n📁 文件已保存到: ${LOCAL_FEEDATA_PATH}`)
  } catch (error) {
    console.error('❌ 保存 localFeeData.json 失败:', error.message)
    process.exit(1)
  }
}

// 运行脚本
syncFeeDataFromProduction().catch((error) => {
  console.error('❌ 同步失败:', error)
  process.exit(1)
})

export { syncFeeDataFromProduction }

