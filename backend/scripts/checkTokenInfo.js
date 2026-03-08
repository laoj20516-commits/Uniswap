/**
 * Script to check token info on-chain for a specific address
 * Usage: node server/scripts/checkTokenInfo.js <address> [chainId]
 */

import { getTokenInfoOnChain } from '../src/routes/tradingApi/services/swappableTokensService.js'

const address = process.argv[2]
const chainIdArg = process.argv[3]

if (!address) {
  console.error('Usage: node server/scripts/checkTokenInfo.js <address> [chainId]')
  console.error('Example: node server/scripts/checkTokenInfo.js 0xd286511359a0b7F3D77D96A4FCe06a9226A24353 1')
  process.exit(1)
}

const chainId = chainIdArg ? parseInt(chainIdArg, 10) : 1 // Default to Ethereum

console.log(`\n查询代币信息:`)
console.log(`地址: ${address}`)
console.log(`链 ID: ${chainId} (${chainId === 1 ? 'Ethereum' : chainId === 10 ? 'Optimism' : chainId === 42220 ? 'Celo' : chainId === 81457 ? 'Blast' : chainId === 43114 ? 'Avalanche' : 'Unknown'})`)
console.log(`\n正在从链上查询...`)

try {
  const tokenInfo = await getTokenInfoOnChain(chainId, address.toLowerCase())

  if (tokenInfo) {
    console.log(`\n✅ 查询成功:`)
    console.log(`Symbol: ${tokenInfo.symbol}`)
    console.log(`Name: ${tokenInfo.name}`)
    console.log(`Decimals: ${tokenInfo.decimals}`)
  } else {
    console.log(`\n❌ 查询失败: 无法从链上获取代币信息`)
    console.log(`可能原因:`)
    console.log(`1. 该地址不是有效的 ERC20 代币合约`)
    console.log(`2. 合约没有实现标准的 symbol() 和 name() 方法`)
    console.log(`3. RPC 节点连接失败或超时`)
  }
} catch (error) {
  console.error(`\n❌ 查询出错:`, error.message)
  console.error(error)
}

process.exit(0)

