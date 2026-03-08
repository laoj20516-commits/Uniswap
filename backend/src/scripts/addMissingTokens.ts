/**
 * Script to add multiple missing tokens to localTokens.json
 *
 * This script adds tokens that are missing from localTokens.json
 * based on the "TokenProject: No local data for" errors.
 *
 * Usage: npx tsx server/src/scripts/addMissingTokens.ts
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { createTokenEntry } from './addTokenToLocalTokens.js'
import { getTokenInfoFromCoinGecko, getTokenInfoFromChain } from './addTokenToLocalTokens.js'
import { Chain } from '../types/chain.js'
import { mapGraphqlChainToTradingApiChainId } from '../constants/chainAddresses.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_FILE = path.resolve(__dirname, '../web/localTokens.json')
const BACKUP_FILE = path.resolve(__dirname, '../web/localTokens.backup.json')

/**
 * Get chain ID from chain name string
 * ✅ 使用统一的链映射函数，替换硬编码
 * Use unified chain mapping function instead of hardcoded values
 *
 * @param chainName - Chain name string (e.g., "BASE", "ETHEREUM")
 * @returns ChainId number, or null if chain is not supported
 */
function getChainIdFromChainName(chainName: string): number | null {
  // Convert string to Chain enum (uppercase)
  const chain = chainName.toUpperCase() as Chain
  const chainId = mapGraphqlChainToTradingApiChainId(chain)
  if (!chainId) {
    return null
  }
  // Convert ChainId enum to number
  return chainId as unknown as number
}

// Tokens to add: [chain, address]
const TOKENS_TO_ADD: Array<[string, string]> = [
  ['BASE', '0x6a091a3406e0073c3cd6340122143009adac0eda'],
  ['ETHEREUM', '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf'],
]

async function addToken(chain: string, address: string): Promise<boolean> {
  const chainId = getChainIdFromChainName(chain)

  if (!chainId) {
    console.error(`❌ Unknown or unsupported chain: ${chain}`)
    return false
  }

  const lowerAddress = address.toLowerCase()

  // Check if token already exists
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ File not found: ${LOCAL_TOKENS_FILE}`)
    return false
  }

  const tokensData = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
  // ✅ 支持两种文件格式：数组格式 [token1, token2, ...] 或对象格式 { tokens: [...] }
  const tokens = Array.isArray(tokensData) ? tokensData : (tokensData.tokens || [])
  const existingToken = tokens.find(
    (t: any) => t.chainId === chainId && t.address?.toLowerCase() === lowerAddress
  )

  if (existingToken) {
    console.log(`ℹ️  Token already exists: ${chain}:${lowerAddress}`)
    return true
  }

  // Try to get token info
  let symbol = ''
  let name = ''
  let decimals = 18
  let logoUrl: string | undefined

  console.log(`  Fetching token info...`)

  // Try CoinGecko first
  const coinGeckoInfo = await getTokenInfoFromCoinGecko(chainId, lowerAddress)
  if (coinGeckoInfo) {
    console.log(`  ✅ Found in CoinGecko: ${coinGeckoInfo.symbol} - ${coinGeckoInfo.name}`)
    symbol = coinGeckoInfo.symbol
    name = coinGeckoInfo.name
    decimals = coinGeckoInfo.decimals
    logoUrl = coinGeckoInfo.logoUrl
  } else {
    // Try blockchain
    const chainInfo = await getTokenInfoFromChain(chainId, lowerAddress)
    if (chainInfo) {
      console.log(`  ✅ Found on chain: ${chainInfo.symbol} - ${chainInfo.name}`)
      symbol = chainInfo.symbol
      name = chainInfo.name
      decimals = chainInfo.decimals
    } else {
      console.warn(`  ⚠️  Could not fetch token info. Using defaults.`)
      symbol = 'TOKEN'
      name = `Token ${lowerAddress.slice(0, 8)}...`
    }
  }

  // Create token entry
  const tokenEntry = createTokenEntry(chain.toUpperCase(), chainId, lowerAddress, symbol, name, decimals, logoUrl)

  // Add token to array
  tokens.push(tokenEntry)

  // Write updated file - 保持原始格式
  if (Array.isArray(tokensData)) {
    // 如果原始是数组，直接写入数组
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokens, null, 2), 'utf-8')
  } else {
    // 如果原始是对象，保持对象格式
    tokensData.tokens = tokens
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  }

  console.log(`  ✅ Token added successfully!`)
  return true
}

async function addMissingTokens() {
  console.log(`Adding ${TOKENS_TO_ADD.length} missing tokens...\n`)

  // Create backup first
  if (fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.log('Creating backup...')
    const tokensData = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
    fs.writeFileSync(BACKUP_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
    console.log(`✅ Backup created: ${BACKUP_FILE}\n`)
  } else {
    console.error(`❌ File not found: ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  let successCount = 0
  let skipCount = 0
  let failCount = 0

  for (let i = 0; i < TOKENS_TO_ADD.length; i++) {
    const [chain, address] = TOKENS_TO_ADD[i]
    console.log(`[${i + 1}/${TOKENS_TO_ADD.length}] Processing ${chain}:${address}...`)
    console.log('─'.repeat(60))

    try {
      const result = await addToken(chain, address)
      if (result) {
        successCount++
      } else {
        skipCount++
      }
    } catch (error) {
      console.error(`  ❌ Failed:`, error instanceof Error ? error.message : String(error))
      failCount++
    }

    console.log('')
  }

  console.log('='.repeat(60))
  console.log(`✅ Completed processing ${TOKENS_TO_ADD.length} tokens`)
  console.log(`   Success: ${successCount}, Skipped: ${skipCount}, Failed: ${failCount}`)
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('addMissingTokens.ts') ||
    process.argv[1]?.endsWith('addMissingTokens.js')) {
  addMissingTokens().catch((error) => {
    console.error('Error:', error)
    process.exit(1)
  })
}

export { addMissingTokens }

