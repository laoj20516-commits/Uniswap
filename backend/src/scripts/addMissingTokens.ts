/**
 * Scan localPools.json for token addresses missing from localTokens.json and add them.
 * Usage: npx tsx backend/src/scripts/addMissingTokens.ts [--scan-pools]
 */
import fs from 'fs'
import path from 'path'
import { createTokenEntry } from './addTokenToLocalTokens.js'
import { getTokenInfoFromCoinGecko, getTokenInfoFromChain } from './addTokenToLocalTokens.js'
import { Chain } from '../types/chain.js'
import { ChainId } from '../types/tradingApi.js'
import { mapGraphqlChainToTradingApiChainId, mapTradingApiChainIdToGraphqlChain } from '../constants/chainAddresses.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')
const LOCAL_POOLS_FILE = path.join(getBackendWebDir(), 'localPools.json')
const BACKUP_FILE = path.join(getBackendWebDir(), 'localTokens.backup.json')

function getChainIdFromChainName(chainName: string): ChainId | null {
  const chain = chainName.toUpperCase() as Chain
  return mapGraphqlChainToTradingApiChainId(chain)
}

function poolTokenAddress(token: { address?: string; id?: string } | undefined): string | null {
  if (!token) {return null}
  const a = token.address?.trim()
  if (a && /^0x[a-fA-F0-9]{40}$/.test(a)) {return a.toLowerCase()}
  const id = token.id?.trim()
  if (id && id.includes(':')) {
    const p = id.split(':')[1]?.trim()
    if (p && /^0x[a-fA-F0-9]{40}$/.test(p)) {return p.toLowerCase()}
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) {return id.toLowerCase()}
  return null
}

function collectTokenAddressesFromLocalPools(): Array<[string, string]> {
  if (!fs.existsSync(LOCAL_POOLS_FILE)) {
    return []
  }
  const raw = JSON.parse(fs.readFileSync(LOCAL_POOLS_FILE, 'utf-8')) as
    | Array<{ chainId?: number; token0?: { address?: string; id?: string }; token1?: { address?: string; id?: string } }>
    | { pools?: Array<{ chainId?: number; token0?: { address?: string; id?: string }; token1?: { address?: string; id?: string } }> }
  const pools = Array.isArray(raw) ? raw : (raw.pools ?? [])
  const seen = new Set<string>()
  const out: Array<[string, string]> = []
  for (const pool of pools) {
    const chainId = pool.chainId
    if (chainId == null || !Number.isFinite(chainId)) {continue}
    const chain = mapTradingApiChainIdToGraphqlChain(chainId)
    if (!chain) {continue}
    for (const token of [pool.token0, pool.token1]) {
      const addr = poolTokenAddress(token)
      if (!addr) {continue}
      const key = `${chainId}:${addr}`
      if (seen.has(key)) {continue}
      seen.add(key)
      out.push([chain, addr])
    }
  }
  return out
}

// Manual seeds (optional); pool scan runs by default unless --manual-only
const MANUAL_TOKENS_TO_ADD: Array<[string, string]> = [
  ['BASE', '0x6a091a3406e0073c3cd6340122143009adac0eda'],
  ['ETHEREUM', '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf'],
  ['ETHEREUM', '0x8292bb45bf1ee4d140127049757c2e0ff06317ed'],
  // mainnet apxUSD (V4 USDC pair); required for Explore/token metadata closed loop
  ['ETHEREUM', '0x98a878b1cd98131b271883b390f68d2c90674665'],
]

async function addToken(chain: string, address: string): Promise<boolean> {
  const chainId = getChainIdFromChainName(chain)

  if (!chainId) {
    console.error(`❌ Unknown or unsupported chain: ${chain}`)
    return false
  }

  const lowerAddress = address.toLowerCase()

  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ File not found: ${LOCAL_TOKENS_FILE}`)
    return false
  }

  const tokensData = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
  const tokens = Array.isArray(tokensData) ? tokensData : (tokensData.tokens || [])
  const existingToken = tokens.find(
    (t: { chainId?: number; address?: string }) => t.chainId === chainId && t.address?.toLowerCase() === lowerAddress
  )

  if (existingToken) {
    console.log(`ℹ️  Token already exists: ${chain}:${lowerAddress}`)
    return true
  }

  let symbol = ''
  let name = ''
  let decimals = 18
  let logoUrl: string | undefined

  console.log(`  Fetching token info...`)

  const coinGeckoInfo = await getTokenInfoFromCoinGecko(chainId, lowerAddress)
  if (coinGeckoInfo) {
    console.log(`  ✅ Found in CoinGecko: ${coinGeckoInfo.symbol} - ${coinGeckoInfo.name}`)
    symbol = coinGeckoInfo.symbol
    name = coinGeckoInfo.name
    decimals = coinGeckoInfo.decimals
    logoUrl = coinGeckoInfo.logoUrl
  } else {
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

  const tokenEntry = createTokenEntry(chain.toUpperCase(), chainId, lowerAddress, symbol, name, decimals, logoUrl)
  tokens.push(tokenEntry)

  if (Array.isArray(tokensData)) {
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokens, null, 2), 'utf-8')
  } else {
    tokensData.tokens = tokens
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokensData, null, 2), 'utf-8')
  }

  console.log(`  ✅ Token added successfully!`)
  return true
}

async function addMissingTokens() {
  const manualOnly = process.argv.includes('--manual-only')
  const fromPools = manualOnly ? [] : collectTokenAddressesFromLocalPools()
  const tokensToAdd: Array<[string, string]> = [...MANUAL_TOKENS_TO_ADD]
  const seen = new Set(tokensToAdd.map(([c, a]) => `${c}:${a.toLowerCase()}`))
  for (const entry of fromPools) {
    const key = `${entry[0]}:${entry[1].toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      tokensToAdd.push(entry)
    }
  }

  console.log(`Adding up to ${tokensToAdd.length} tokens (${fromPools.length} from localPools scan)...\n`)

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

  for (let i = 0; i < tokensToAdd.length; i++) {
    const [chain, address] = tokensToAdd[i]
    console.log(`[${i + 1}/${tokensToAdd.length}] Processing ${chain}:${address}...`)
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
  console.log(`✅ Completed processing ${tokensToAdd.length} tokens`)
  console.log(`   Success: ${successCount}, Skipped: ${skipCount}, Failed: ${failCount}`)
}

if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('addMissingTokens.ts') ||
    process.argv[1]?.endsWith('addMissingTokens.js')) {
  addMissingTokens().catch((error) => {
    console.error('Error:', error)
    process.exit(1)
  })
}

export { addMissingTokens, collectTokenAddressesFromLocalPools }
