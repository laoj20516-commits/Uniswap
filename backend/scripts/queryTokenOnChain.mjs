/**
 * Script to query token info on-chain
 * Usage: node server/scripts/queryTokenOnChain.mjs <address> [chainId]
 */

import { getTokenInfoOnChain } from '../src/routes/tradingApi/services/swappableTokensService.js'

const address = process.argv[2]
const chainIdArg = process.argv[3]

if (!address) {
  console.error('Usage: node server/scripts/queryTokenOnChain.mjs <address> [chainId]')
  console.error('Example: node server/scripts/queryTokenOnChain.mjs 0xd286511359a0b7F3D77D96A4FCe06a9226A24353 1')
  process.exit(1)
}

const chainId = chainIdArg ? parseInt(chainIdArg, 10) : 1 // Default to Ethereum

const chainNames = {
  1: 'Ethereum',
  10: 'Optimism',
  42220: 'Celo',
  81457: 'Blast',
  43114: 'Avalanche',
  8453: 'Base',
}

console.log(`\n查询代币信息:`)
console.log(`地址: ${address}`)
console.log(`链 ID: ${chainId} (${chainNames[chainId] || 'Unknown'})`)
console.log(`\n正在从链上查询...\n`)

try {
  const tokenInfo = await getTokenInfoOnChain(chainId, address.toLowerCase())
  
  if (tokenInfo) {
    console.log(`✅ 查询成功:`)
    console.log(`Symbol: ${tokenInfo.symbol}`)
    console.log(`Name: ${tokenInfo.name}`)
    console.log(`Decimals: ${tokenInfo.decimals}`)
    console.log(`\n该代币的实际信息:`)
    console.log(`- Symbol: "${tokenInfo.symbol}"`)
    console.log(`- Name: "${tokenInfo.name}"`)
    console.log(`- Decimals: ${tokenInfo.decimals}`)
  } else {
    console.log(`❌ 查询失败: 无法从链上获取代币信息`)
    console.log(`\n可能原因:`)
    console.log(`1. 该地址不是有效的 ERC20 代币合约`)
    console.log(`2. 合约没有实现标准的 symbol() 和 name() 方法`)
    console.log(`3. RPC 节点连接失败或超时`)
    console.log(`4. 该地址可能是一个普通地址，不是代币合约`)
  }
} catch (error) {
  console.error(`\n❌ 查询出错:`, error.message)
  if (error.stack) {
    console.error(error.stack)
  }
}

process.exit(0)

