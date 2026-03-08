/**
 * 手动添加已知有费用的代币到 localFeeData.json
 *
 * 这个脚本会添加一些已知有买卖费用的代币（如某些 meme 币、Fee-on-Transfer 代币）
 * 费用数据来自公开资料和合约分析
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DATA_DIR = path.resolve(__dirname, '../src/web')
const LOCAL_FEEDATA_PATH = path.join(WEB_DATA_DIR, 'localFeeData.json')

/**
 * 已知有费用的代币列表
 * 注意：这些数据需要根据实际合约和公开资料验证
 * 格式：{ chain, chainId, address, sellFeeBps, buyFeeBps, feeTakenOnTransfer, ... }
 */
const KNOWN_FEE_TOKENS = [
  // 已知有费用的代币列表
  // 注意：这些数据来自公开资料和合约分析，需要定期验证和更新
  // 费用单位：basis points (bps)，100 bps = 1%

  // ============================================
  // Ethereum 主网代币
  // ============================================

  // Fee-on-Transfer 测试代币（在 permit2 测试中使用）
  {
    chain: 'ETHEREUM',
    chainId: 1,
    address: '0xf5238462e7235c7b62811567e63dd17d12c2eaa0', // Fee-on-Transfer 测试代币
    sellFeeBps: '100', // 1%
    buyFeeBps: '100',  // 1%
    feeTakenOnTransfer: true,
    externalTransferFailed: false,
    sellReverted: false,
  },

  // Reflect Finance (RFI) - Reflection token
  // 每笔交易收取 1% 费用，分配给持有者
  {
    chain: 'ETHEREUM',
    chainId: 1,
    address: '0xa1afffe3f4d611d252010e3eaf6f4d77088b0cd7', // Reflect Finance (RFI)
    sellFeeBps: '100', // 1% 卖出费用
    buyFeeBps: '100',  // 1% 买入费用
    feeTakenOnTransfer: true,
    externalTransferFailed: false,
    sellReverted: false,
  },

  // ============================================
  // 注意：以下代币的费用数据需要从实际合约或公开 API 验证
  // 你可以通过以下方式获取真实费用数据：
  // 1. 查看代币合约代码（Etherscan）
  // 2. 使用 Token Sniffer、GoPlus 等安全扫描工具
  // 3. 查询 Blockaid 或其他费用检测 API
  // 4. 分析链上交易数据
  // ============================================

  // 添加更多代币的示例格式：
  // {
  //   chain: 'ETHEREUM',        // 链名称
  //   chainId: 1,               // 链 ID
  //   address: '0x...',         // 代币地址（小写）
  //   sellFeeBps: '200',        // 卖出费用（basis points，200 = 2%）
  //   buyFeeBps: '150',         // 买入费用（basis points，150 = 1.5%）
  //   feeTakenOnTransfer: true,  // 是否在转账时收费
  //   externalTransferFailed: false, // 外部转账是否失败
  //   sellReverted: false,      // 卖出是否回滚
  // },

  // 注意：SafeMoon、BabyDoge 等代币主要在 BNB Chain (BSC) 上，
  // 如果需要在 BSC 上添加，请使用 chain: 'BNB', chainId: 56
]

/**
 * 添加已知有费用的代币
 */
function addKnownFeeTokens() {
  console.log('🚀 开始添加已知有费用的代币...\n')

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

  // 创建映射以便快速查找和更新
  const feeDataMap = new Map()
  existingFeeData.forEach((item) => {
    const key = `${item.chainId}:${item.address.toLowerCase()}`
    feeDataMap.set(key, item)
  })

  let addedCount = 0
  let updatedCount = 0

  // 处理已知有费用的代币
  for (const token of KNOWN_FEE_TOKENS) {
    const key = `${token.chainId}:${token.address.toLowerCase()}`
    const id = `${token.chainId}:${token.address.toLowerCase()}`

    if (feeDataMap.has(key)) {
      // 更新现有代币的费用数据
      const existing = feeDataMap.get(key)
      const hasChange =
        (token.sellFeeBps && token.sellFeeBps !== (existing.sellFeeBps || '0')) ||
        (token.buyFeeBps && token.buyFeeBps !== (existing.buyFeeBps || '0')) ||
        (token.feeTakenOnTransfer !== undefined && token.feeTakenOnTransfer !== existing.feeTakenOnTransfer) ||
        (token.externalTransferFailed !== undefined &&
          token.externalTransferFailed !== existing.externalTransferFailed) ||
        (token.sellReverted !== undefined && token.sellReverted !== existing.sellReverted)

      if (hasChange) {
        Object.assign(existing, {
          sellFeeBps: token.sellFeeBps || existing.sellFeeBps || '0',
          buyFeeBps: token.buyFeeBps || existing.buyFeeBps || '0',
          feeTakenOnTransfer: token.feeTakenOnTransfer ?? existing.feeTakenOnTransfer ?? false,
          externalTransferFailed: token.externalTransferFailed ?? existing.externalTransferFailed ?? false,
          sellReverted: token.sellReverted ?? existing.sellReverted ?? false,
        })
        updatedCount++
        console.log(`✅ 更新代币费用: ${token.chain}:${token.address}`)
      }
    } else {
      // 添加新代币
      const newToken = {
        chain: token.chain,
        chainId: token.chainId,
        address: token.address.toLowerCase(),
        id,
        sellFeeBps: token.sellFeeBps || '0',
        buyFeeBps: token.buyFeeBps || '0',
        feeTakenOnTransfer: token.feeTakenOnTransfer ?? false,
        externalTransferFailed: token.externalTransferFailed ?? false,
        sellReverted: token.sellReverted ?? false,
      }
      feeDataMap.set(key, newToken)
      addedCount++
      console.log(`✅ 添加新代币: ${token.chain}:${token.address}`)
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

    console.log(`\n✅ 完成！`)
    console.log(`📊 统计信息:`)
    console.log(`   - 添加新代币: ${addedCount}`)
    console.log(`   - 更新代币: ${updatedCount}`)
    console.log(`   - 总代币数: ${updatedFeeData.length}`)

    // 统计有非零费用的代币
    const withFees = updatedFeeData.filter(
      (fd) => (fd.sellFeeBps && fd.sellFeeBps !== '0') || (fd.buyFeeBps && fd.buyFeeBps !== '0')
    )
    console.log(`   - 有非零费用的代币: ${withFees.length}`)

    console.log(`\n📁 文件已保存到: ${LOCAL_FEEDATA_PATH}`)
    console.log(`\n💡 提示: 可以在 KNOWN_FEE_TOKENS 数组中添加更多已知有费用的代币`)
  } catch (error) {
    console.error('❌ 保存 localFeeData.json 失败:', error.message)
    process.exit(1)
  }
}

// 运行脚本
addKnownFeeTokens()

export { addKnownFeeTokens, KNOWN_FEE_TOKENS }

