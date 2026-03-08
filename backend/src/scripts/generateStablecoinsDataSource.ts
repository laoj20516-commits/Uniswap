/**
 * Script to generate stablecoins.json from ERC20_ADDRESSES (chainAddresses.ts)
 *
 * Uses backend/src/constants/chainAddresses.ts ERC20_ADDRESSES as the single source of truth,
 * generating a complete stablecoins.json with full token structure matching
 * LocalTokenDataSource / unifiedDataSource schema.
 *
 * Usage:
 *   npx tsx backend/src/scripts/generateStablecoinsDataSource.ts
 *   npm run generate:stablecoins
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { Chain } from '../types/chain.js'
import { ERC20_ADDRESSES, DEFAULT_NATIVE_ADDRESS, getChainId, CHAIN_TO_CHAIN_ID } from '../constants/chainAddresses.js'
import { createTokenEntry } from './addTokenToLocalTokens.js'
import { getTokenMetadata, deriveSymbolFromKey } from './erc20TokenMetadata.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const STABLECOINS_DATA_SOURCE_FILE = path.resolve(__dirname, '../web/stablecoins.json')

const NATIVE_PLACEHOLDER_LOWER = DEFAULT_NATIVE_ADDRESS.toLowerCase()

function isNativePlaceholder(address: string): boolean {
  if (!address || typeof address !== 'string') return true
  return address.toLowerCase() === NATIVE_PLACEHOLDER_LOWER
}

/** EVM address regex */
const EVM_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/
/** Solana base58 address (32-44 chars) */
const SOLANA_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
/** Polygon POL native (special address) */
const POLYGON_POL_ADDRESS = '0x0000000000000000000000000000000000001010'

function isValidAddress(address: string, chainId: number): boolean {
  if (!address || typeof address !== 'string') return false
  if (chainId === 101) {
    return SOLANA_ADDRESS_REGEX.test(address)
  }
  if (address.toLowerCase() === POLYGON_POL_ADDRESS.toLowerCase()) return true
  return EVM_ADDRESS_REGEX.test(address)
}

/**
 * Generate stablecoins.json from ERC20_ADDRESSES
 */
function generateStablecoinsDataSource(): void {
  console.log('🚀 Generating stablecoins.json from ERC20_ADDRESSES (chainAddresses.ts)...\n')

  const stablecoinTokens: unknown[] = []
  const seen = new Set<string>() // "chainId:address" for dedup
  const errors: Array<{ chain: Chain; tokenKey: string; address: string; reason: string }> = []
  let totalProcessed = 0

  for (const [chain, tokens] of Object.entries(ERC20_ADDRESSES)) {
    if (!tokens || typeof tokens !== 'object') continue

    const chainEnum = chain as Chain
    const chainId = CHAIN_TO_CHAIN_ID[chainEnum]
    if (chainId == null) {
      errors.push({ chain: chainEnum, tokenKey: '', address: '', reason: `No chainId for ${chain}` })
      continue
    }

    const chainStr = String(chainEnum)
    const isSolana = chainId === 101

    for (const [tokenKey, address] of Object.entries(tokens)) {
      if (!address || typeof address !== 'string') continue
      if (isNativePlaceholder(address)) continue
      const dedupKey = chainId === 101 ? `${chainId}:${address}` : `${chainId}:${address.toLowerCase()}`
      if (seen.has(dedupKey)) continue
      seen.add(dedupKey)
      totalProcessed++

      if (!isValidAddress(address, chainId)) {
        errors.push({ chain: chainEnum, tokenKey, address, reason: `Invalid address format` })
        continue
      }

      const meta = getTokenMetadata(tokenKey)
      const symbol = meta?.symbol ?? deriveSymbolFromKey(tokenKey)
      const name = meta?.name ?? symbol
      const decimals = meta?.decimals ?? 18

      try {
        const tokenEntry = createTokenEntry(
          chainStr,
          chainId,
          address,
          symbol,
          name,
          decimals,
          undefined,
          isSolana
        )
        stablecoinTokens.push(tokenEntry)
        console.log(`  ✅ ${chainStr}:${symbol} - ${name}`)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        errors.push({ chain: chainEnum, tokenKey, address, reason: msg })
        console.error(`  ❌ ${chainStr}:${symbol} - ${msg}`)
      }
    }
  }

  if (errors.length > 0) {
    console.error(`\n❌ Found ${errors.length} error(s):`)
    for (const { chain, tokenKey, reason } of errors) {
      console.error(`   ${chain}:${tokenKey} - ${reason}`)
    }
  }

  if (stablecoinTokens.length === 0) {
    console.error('\n❌ No valid tokens to generate')
    process.exit(1)
  }

  console.log(`\n📝 Writing stablecoins.json...`)
  fs.writeFileSync(STABLECOINS_DATA_SOURCE_FILE, JSON.stringify(stablecoinTokens, null, 2), 'utf-8')

  console.log(`✅ Generated stablecoins.json with ${stablecoinTokens.length} tokens`)
  console.log(`   File: ${STABLECOINS_DATA_SOURCE_FILE}\n`)

  console.log('📊 Summary:')
  console.log(`   ✅ Success: ${stablecoinTokens.length}`)
  if (errors.length > 0) {
    console.log(`   ❌ Errors: ${errors.length}`)
  }
  console.log(`   📝 Total from ERC20_ADDRESSES: ${totalProcessed}`)
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('generateStablecoinsDataSource.ts') ||
  process.argv[1]?.endsWith('generateStablecoinsDataSource.js')
) {
  generateStablecoinsDataSource()
}

export { generateStablecoinsDataSource }
