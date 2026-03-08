/**
 * Script to batch update/add multiple tokens to localTokens.json
 *
 * Usage:
 *   # From JSON config file
 *   npx tsx server/src/scripts/batchUpdateTokens.ts --config tokens-to-update.json
 *
 *   # From command line arguments (JSON array)
 *   npx tsx server/src/scripts/batchUpdateTokens.ts --tokens '[{"chain":"ARBITRUM","address":"0x...","symbol":"USDT","name":"Tether USD","decimals":6}]'
 *
 *   # From command line arguments (inline - single token)
 *   npx tsx server/src/scripts/batchUpdateTokens.ts ARBITRUM 0x594db0ee397c0f16601446f80005d417f0616945 USDT "Tether USD" 6
 *
 * Config file format (tokens-to-update.json):
 *   [
 *     {
 *       "chain": "ARBITRUM",
 *       "address": "0x594db0ee397c0f16601446f80005d417f0616945",
 *       "symbol": "USDT",
 *       "name": "Tether USD",
 *       "decimals": 6,
 *       "logoUrl": "https://..." // optional
 *     },
 *     ...
 *   ]
 *
 * Examples:
 *   npx tsx server/src/scripts/batchUpdateTokens.ts --config tokens-to-update.json
 *   npx tsx server/src/scripts/batchUpdateTokens.ts ARBITRUM 0x594db0ee397c0f16601446f80005d417f0616945 USDT "Tether USD" 6
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { Chain } from '../types/chain.js'
import { mapGraphqlChainToTradingApiChainId } from '../constants/chainAddresses.js'
import { createTokenEntry } from './addTokenToLocalTokens.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_FILE = path.resolve(__dirname, '../web/localTokens.json')
const BACKUP_FILE = path.resolve(__dirname, '../web/localTokens.backup.json')

interface TokenUpdate {
  chain: string
  address: string
  symbol?: string
  name?: string
  decimals?: number
  logoUrl?: string
}

/**
 * Get chain ID from chain name string
 */
function getChainIdFromChainName(chainName: string): number | null {
  const chain = chainName.toUpperCase() as Chain
  const chainId = mapGraphqlChainToTradingApiChainId(chain)
  if (!chainId) {
    return null
  }
  return chainId as unknown as number
}

/**
 * Parse command line arguments
 */
function parseArgs(): {
  tokens: TokenUpdate[]
  configFile?: string
} {
  const args = process.argv.slice(2)

  // Check for --config option
  const configIndex = args.indexOf('--config')
  if (configIndex !== -1 && configIndex + 1 < args.length) {
    const configFile = args[configIndex + 1]
    const configPath = path.isAbsolute(configFile)
      ? configFile
      : path.resolve(process.cwd(), configFile)

    if (!fs.existsSync(configPath)) {
      console.error(`❌ Config file not found: ${configPath}`)
      process.exit(1)
    }

    const configContent = fs.readFileSync(configPath, 'utf-8')
    const tokens = JSON.parse(configContent) as TokenUpdate[]

    if (!Array.isArray(tokens)) {
      console.error(`❌ Config file must contain a JSON array of tokens`)
      process.exit(1)
    }

    return { tokens, configFile: configPath }
  }

  // Check for --tokens option (JSON string)
  const tokensIndex = args.indexOf('--tokens')
  if (tokensIndex !== -1 && tokensIndex + 1 < args.length) {
    const tokensJson = args[tokensIndex + 1]
    try {
      const tokens = JSON.parse(tokensJson) as TokenUpdate[]
      if (!Array.isArray(tokens)) {
        console.error(`❌ --tokens must be a JSON array`)
        process.exit(1)
      }
      return { tokens }
    } catch (error) {
      console.error(`❌ Invalid JSON in --tokens: ${error}`)
      process.exit(1)
    }
  }

  // Parse inline arguments: chain address [symbol] [name] [decimals] [logoUrl]
  // This allows single token updates: ARBITRUM 0x... USDT "Tether USD" 6
  if (args.length >= 2) {
    const [chain, address, symbol, name, decimalsStr, logoUrl] = args
    const decimals = decimalsStr ? parseInt(decimalsStr, 10) : undefined

    if (isNaN(decimals as number) && decimalsStr) {
      console.error(`❌ Invalid decimals: ${decimalsStr}`)
      process.exit(1)
    }

    const token: TokenUpdate = {
      chain,
      address,
      symbol: symbol || undefined,
      name: name || undefined,
      decimals,
      logoUrl: logoUrl || undefined,
    }

    return { tokens: [token] }
  }

  // No arguments provided
  console.error('Usage:')
  console.error('  npx tsx server/src/scripts/batchUpdateTokens.ts --config <config-file>')
  console.error('  npx tsx server/src/scripts/batchUpdateTokens.ts --tokens \'[{"chain":"ARBITRUM","address":"0x...","symbol":"USDT","name":"Tether USD","decimals":6}]\'')
  console.error('  npx tsx server/src/scripts/batchUpdateTokens.ts <chain> <address> [symbol] [name] [decimals] [logoUrl]')
  console.error('\nConfig file format (JSON array):')
  console.error('  [')
  console.error('    {')
  console.error('      "chain": "ARBITRUM",')
  console.error('      "address": "0x594db0ee397c0f16601446f80005d417f0616945",')
  console.error('      "symbol": "USDT",')
  console.error('      "name": "Tether USD",')
  console.error('      "decimals": 6')
  console.error('    }')
  console.error('  ]')
  process.exit(1)
}

/**
 * Update or add a single token
 */
function processToken(token: TokenUpdate, index: number, total: number, tokens: any[], isArrayFormat: boolean): boolean {
  const { chain, address, symbol, name, decimals, logoUrl } = token

  console.log(`\n[${index + 1}/${total}] Processing: ${chain}:${address}`)

  const chainId = getChainIdFromChainName(chain)
  if (!chainId) {
    console.error(`  ❌ Unknown or unsupported chain: ${chain}`)
    return false
  }

  const lowerAddress = address.toLowerCase()
  const tokenIndex = tokens.findIndex(
    (t: any) => t.chainId === chainId && t.address?.toLowerCase() === lowerAddress
  )

  try {
    if (tokenIndex !== -1) {
      // Update existing token
      console.log(`  📝 Token exists, updating...`)
      const existingToken = tokens[tokenIndex]

      let hasChanges = false

      if (symbol !== undefined && symbol !== existingToken.symbol) {
        console.log(`    Updating symbol: "${existingToken.symbol || 'N/A'}" -> "${symbol}"`)
        existingToken.symbol = symbol
        hasChanges = true
      }

      if (name !== undefined && name !== existingToken.name) {
        console.log(`    Updating name: "${existingToken.name || 'N/A'}" -> "${name}"`)
        existingToken.name = name
        hasChanges = true
      }

      if (decimals !== undefined && decimals !== existingToken.decimals) {
        console.log(`    Updating decimals: ${existingToken.decimals || 'N/A'} -> ${decimals}`)
        existingToken.decimals = decimals
        hasChanges = true
      }

      if (logoUrl !== undefined && logoUrl !== existingToken.logoURI) {
        console.log(`    Updating logoURI: "${existingToken.logoURI || 'N/A'}" -> "${logoUrl}"`)
        existingToken.logoURI = logoUrl
        hasChanges = true
      }

      if (!hasChanges) {
        console.log(`  ℹ️  No changes needed`)
        return true
      }

      // Update nested fields
      if (existingToken.project) {
        if (symbol !== undefined) {
          const projectId = symbol.toLowerCase().replace(/[^a-z0-9]/g, '')
          existingToken.project.id = projectId
        }
        if (name !== undefined) {
          existingToken.project.name = name
        }
        if (logoUrl !== undefined) {
          existingToken.project.logoURI = logoUrl
        }
        if (existingToken.project.tokens && existingToken.project.tokens[0]) {
          if (symbol !== undefined) existingToken.project.tokens[0].symbol = symbol
          if (name !== undefined) existingToken.project.tokens[0].name = name
          if (decimals !== undefined) existingToken.project.tokens[0].decimals = decimals
        }
      }

      if (existingToken.market && existingToken.market.token) {
        if (symbol !== undefined) existingToken.market.token.symbol = symbol
        if (name !== undefined) existingToken.market.token.name = name
        if (decimals !== undefined) existingToken.market.token.decimals = decimals
      }

      tokens[tokenIndex] = existingToken
      console.log(`  ✅ Token updated successfully`)
      return true
    } else {
      // Add new token
      console.log(`  ➕ Token does not exist, adding...`)

      // Use provided values or defaults
      const finalSymbol = symbol || 'TOKEN'
      const finalName = name || `Token ${lowerAddress.substring(0, 10)}...`
      const finalDecimals = decimals !== undefined ? decimals : 18

      if (!symbol || !name) {
        console.log(`  ⚠️  Using defaults: symbol="${finalSymbol}", name="${finalName}", decimals=${finalDecimals}`)
      }

      const tokenEntry = createTokenEntry(
        chain.toUpperCase(),
        chainId,
        lowerAddress,
        finalSymbol,
        finalName,
        finalDecimals,
        logoUrl
      )

      tokens.push(tokenEntry)
      console.log(`  ✅ Token added successfully`)
      return true
    }
  } catch (error: any) {
    console.error(`  ❌ Error processing token: ${error.message || error}`)
    if (error.stack) {
      console.error(`  Stack: ${error.stack}`)
    }
    return false
  }
}

/**
 * Main function
 */
async function batchUpdateTokens() {
  const { tokens, configFile } = parseArgs()

  console.log(`\n🚀 Batch Update Tokens`)
  console.log(`   Total tokens: ${tokens.length}`)
  if (configFile) {
    console.log(`   Config file: ${configFile}`)
  }
  console.log('')

  // Validate all tokens first
  const validTokens: TokenUpdate[] = []
  const invalidTokens: Array<{ token: TokenUpdate; reason: string }> = []

  for (const token of tokens) {
    const chainId = getChainIdFromChainName(token.chain)
    if (!chainId) {
      invalidTokens.push({ token, reason: `Unknown chain: ${token.chain}` })
      continue
    }

    if (!token.address || !token.address.match(/^0x[0-9a-fA-F]{40}$/)) {
      invalidTokens.push({ token, reason: `Invalid address: ${token.address}` })
      continue
    }

    validTokens.push(token)
  }

  if (invalidTokens.length > 0) {
    console.error(`\n❌ Found ${invalidTokens.length} invalid token(s):`)
    for (const { token, reason } of invalidTokens) {
      console.error(`   ${token.chain}:${token.address} - ${reason}`)
    }
    console.error('')
  }

  if (validTokens.length === 0) {
    console.error('❌ No valid tokens to process')
    process.exit(1)
  }

  // Check if file exists
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ File not found: ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  // Load tokens
  const tokensData = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
  const isArrayFormat = Array.isArray(tokensData)
  const tokensArray = isArrayFormat ? tokensData : (tokensData.tokens || [])

  // Create backup before making changes
  console.log('📦 Creating backup...')
  fs.writeFileSync(BACKUP_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  console.log(`✅ Backup created: ${BACKUP_FILE}\n`)

  // Process tokens
  const results = {
    success: 0,
    failed: 0,
  }

  for (let i = 0; i < validTokens.length; i++) {
    const success = processToken(validTokens[i], i, validTokens.length, tokensArray, isArrayFormat)
    if (success) {
      results.success++
    } else {
      results.failed++
    }
  }

  // Write updated file
  if (isArrayFormat) {
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokensArray, null, 2), 'utf-8')
  } else {
    tokensData.tokens = tokensArray
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  }

  // Summary
  console.log(`\n\n📊 Summary:`)
  console.log(`   ✅ Success: ${results.success}`)
  console.log(`   ❌ Failed: ${results.failed}`)
  console.log(`   📝 Total: ${validTokens.length}`)

  if (results.failed > 0) {
    process.exit(1)
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('batchUpdateTokens.ts') ||
    process.argv[1]?.endsWith('batchUpdateTokens.js')) {
  batchUpdateTokens().catch((error) => {
    console.error('Fatal error:', error)
    process.exit(1)
  })
}

export { batchUpdateTokens }
