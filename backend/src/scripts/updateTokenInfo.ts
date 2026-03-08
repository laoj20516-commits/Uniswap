/**
 * Script to update token information in localTokens.json
 *
 * Usage:
 *   npx tsx server/src/scripts/updateTokenInfo.ts <chain> <address> [--symbol SYMBOL] [--name NAME] [--decimals DECIMALS] [--logoUrl LOGO_URL]
 *   npm run update:token-info -- <chain> <address> [--symbol SYMBOL] [--name NAME] [--decimals DECIMALS] [--logoUrl LOGO_URL]
 *
 * Examples:
 *   npx tsx server/src/scripts/updateTokenInfo.ts BASE 0x6a091a3406e0073c3cd6340122143009adac0eda --symbol USDC --name "USD Coin"
 *   npx tsx server/src/scripts/updateTokenInfo.ts ETHEREUM 0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf --name "Coinbase Wrapped Bitcoin"
 *   npm run update:token-info -- BASE 0x6a091a3406e0073c3cd6340122143009adac0eda --symbol USDC --name "USD Coin"
 *
 * Note: When using npm run, use '--' to pass arguments to the script
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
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

/**
 * Parse command line arguments
 */
function parseArgs(): {
  chain: string
  address: string
  symbol?: string
  name?: string
  decimals?: number
  logoUrl?: string
} {
  const args = process.argv.slice(2)

  if (args.length < 2) {
    console.error('Usage: npx tsx server/src/scripts/updateTokenInfo.ts <chain> <address> [--symbol SYMBOL] [--name NAME] [--decimals DECIMALS] [--logoUrl LOGO_URL]')
    console.error('\nExamples:')
    console.error('  npx tsx server/src/scripts/updateTokenInfo.ts BASE 0x6a091a3406e0073c3cd6340122143009adac0eda --symbol USDC --name "USD Coin"')
    console.error('  npx tsx server/src/scripts/updateTokenInfo.ts ETHEREUM 0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf --name "Coinbase Wrapped Bitcoin"')
    process.exit(1)
  }

  const chain = args[0]
  const address = args[1]
  const options: { symbol?: string; name?: string; decimals?: number; logoUrl?: string } = {}

  // Parse options (支持 --key value 和 --key=value 格式)
  for (let i = 2; i < args.length; i++) {
    const arg = args[i]

    // Handle --key=value format
    if (arg.includes('=')) {
      const [key, value] = arg.split('=', 2)
      if (key === '--symbol') {
        options.symbol = value
      } else if (key === '--name') {
        options.name = value
      } else if (key === '--decimals') {
        options.decimals = parseInt(value, 10)
        if (isNaN(options.decimals)) {
          console.error('Invalid decimals value')
          process.exit(1)
        }
      } else if (key === '--logoUrl') {
        options.logoUrl = value
      }
      continue
    }

    // Handle --key value format
    if (arg === '--symbol' && i + 1 < args.length) {
      options.symbol = args[++i]
    } else if (arg === '--name' && i + 1 < args.length) {
      options.name = args[++i]
    } else if (arg === '--decimals' && i + 1 < args.length) {
      options.decimals = parseInt(args[++i], 10)
      if (isNaN(options.decimals)) {
        console.error('Invalid decimals value')
        process.exit(1)
      }
    } else if (arg === '--logoUrl' && i + 1 < args.length) {
      options.logoUrl = args[++i]
    } else if (arg.startsWith('--')) {
      console.warn(`⚠️  Unknown option: ${arg}`)
    }
  }

  return { chain, address, ...options }
}

/**
 * Update token information
 */
async function updateTokenInfo() {
  const { chain, address, symbol, name, decimals, logoUrl } = parseArgs()

  const chainId = getChainIdFromChainName(chain)

  if (!chainId) {
    console.error(`❌ Unknown or unsupported chain: ${chain}`)
    console.error(`Supported chains: ETHEREUM, POLYGON, ARBITRUM, OPTIMISM, BASE, BNB, AVALANCHE, CELO, BLAST, etc.`)
    process.exit(1)
  }

  const lowerAddress = address.toLowerCase()

  // Check if file exists
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ File not found: ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  // Load tokens
  const tokensData = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
  // ✅ 支持两种文件格式：数组格式 [token1, token2, ...] 或对象格式 { tokens: [...] }
  const tokens = Array.isArray(tokensData) ? tokensData : (tokensData.tokens || [])
  const isArrayFormat = Array.isArray(tokensData)

  // Find token
  const tokenIndex = tokens.findIndex(
    (t: any) => t.chainId === chainId && t.address?.toLowerCase() === lowerAddress
  )

  if (tokenIndex === -1) {
    console.error(`❌ Token not found: ${chain}:${lowerAddress}`)
    console.error(`\n💡 Tip: Use 'npm run add:missing-tokens' to add new tokens`)
    process.exit(1)
  }

  const token = tokens[tokenIndex]
  const originalToken = JSON.parse(JSON.stringify(token)) // Deep copy for comparison

  console.log(`Found token: ${chain}:${lowerAddress}`)
  console.log(`Current info:`)
  console.log(`  Symbol: ${token.symbol || 'N/A'}`)
  console.log(`  Name: ${token.name || 'N/A'}`)
  console.log(`  Decimals: ${token.decimals || 'N/A'}`)
  console.log(`  LogoURI: ${token.logoURI || 'N/A'}`)
  console.log('')

  // Update fields
  let hasChanges = false

  if (symbol !== undefined && symbol !== token.symbol) {
    console.log(`  Updating symbol: "${token.symbol || 'N/A'}" -> "${symbol}"`)
    token.symbol = symbol
    hasChanges = true
  }

  if (name !== undefined && name !== token.name) {
    console.log(`  Updating name: "${token.name || 'N/A'}" -> "${name}"`)
    token.name = name
    hasChanges = true
  }

  if (decimals !== undefined && decimals !== token.decimals) {
    console.log(`  Updating decimals: ${token.decimals || 'N/A'} -> ${decimals}`)
    token.decimals = decimals
    hasChanges = true
  }

  if (logoUrl !== undefined && logoUrl !== token.logoURI) {
    console.log(`  Updating logoURI: "${token.logoURI || 'N/A'}" -> "${logoUrl}"`)
    token.logoURI = logoUrl
    hasChanges = true
  }

  if (!hasChanges) {
    console.log('ℹ️  No changes to apply. All specified values are already set.')
    return
  }

  // Update project data if it exists
  if (token.project) {
    if (symbol !== undefined && token.project.name !== name) {
      // Update project name if name is provided
      if (name !== undefined) {
        token.project.name = name
      }
      // Update project ID based on new symbol
      if (symbol !== undefined) {
        const projectId = symbol.toLowerCase().replace(/[^a-z0-9]/g, '')
        token.project.id = projectId
      }
      // Update logoURI in project if logoUrl is provided
      if (logoUrl !== undefined) {
        token.project.logoURI = logoUrl
      }
    }

    // Update tokens array in project
    if (token.project.tokens && Array.isArray(token.project.tokens) && token.project.tokens.length > 0) {
      const projectToken = token.project.tokens[0]
      if (symbol !== undefined) projectToken.symbol = symbol
      if (name !== undefined) projectToken.name = name
      if (decimals !== undefined) projectToken.decimals = decimals
    }
  }

  // Update market data if it exists
  if (token.market && token.market.token) {
    if (symbol !== undefined) token.market.token.symbol = symbol
    if (name !== undefined) token.market.token.name = name
    if (decimals !== undefined) token.market.token.decimals = decimals
  }

  // Create backup
  console.log('\nCreating backup...')
  fs.writeFileSync(BACKUP_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  console.log(`✅ Backup created: ${BACKUP_FILE}`)

  // Update token in array
  tokens[tokenIndex] = token

  // Write updated file
  if (isArrayFormat) {
    // 如果原始是数组，直接写入数组
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokens, null, 2), 'utf-8')
  } else {
    // 如果原始是对象，保持对象格式
    tokensData.tokens = tokens
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  }

  console.log('\n✅ Token updated successfully!')
  console.log('\nUpdated token info:')
  console.log(`  Symbol: ${token.symbol || 'N/A'}`)
  console.log(`  Name: ${token.name || 'N/A'}`)
  console.log(`  Decimals: ${token.decimals || 'N/A'}`)
  console.log(`  LogoURI: ${token.logoURI || 'N/A'}`)
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('updateTokenInfo.ts') ||
    process.argv[1]?.endsWith('updateTokenInfo.js')) {
  updateTokenInfo().catch((error) => {
    console.error('Error:', error)
    process.exit(1)
  })
}

export { updateTokenInfo }

