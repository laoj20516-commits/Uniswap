/**
 * Backfill logoUrl on tokenInfoFromRpc.json from upstream production sources.
 *
 * Priority (local, no network by default):
 * 1. chain_logo_uris / logo_uris / coingecko_uris JSON
 * 2. tokenlist + web mirror lists + default-token-list (logoURI)
 * 3. localTokens.json (logoURI / project.logoUrl)
 * 4. cross-chain same-address logo from the sources above
 *
 * Optional network (--fetch-coingecko): CoinGecko contract API for entries still missing logoUrl.
 *
 * Usage:
 *   yarn enrich:token-info-from-rpc-logos
 *   yarn enrich:token-info-from-rpc-logos --dry-run
 *   yarn enrich:token-info-from-rpc-logos --fetch-coingecko --limit 500
 *   yarn enrich:token-info-from-rpc-logos --force
 *
 * CoinGecko: set COINGECKO_API_KEY for pro-api (higher limits). Without a key, use a higher
 * TOKEN_INFO_COINGECKO_INTERVAL_MS (e.g. 3000) to reduce 429s.
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { CoinGeckoRateLimitError, getTokenInfoFromCoinGecko } from './addTokenToLocalTokens.js'
import {
  parseTokenInfoRpcKey,
  resolveProductionLogoUrl,
  type TokenInfoRpcEntry,
} from './tokenMetadataFromRpc.js'

const TOKEN_INFO_FILE = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')
const COINGECKO_MIN_INTERVAL_MS = Math.max(
  250,
  Number.parseInt(process.env.TOKEN_INFO_COINGECKO_INTERVAL_MS ?? '2000', 10) || 2000,
)
const COINGECKO_RATE_LIMIT_BACKOFF_MS = Math.max(
  15_000,
  Number.parseInt(process.env.TOKEN_INFO_COINGECKO_BACKOFF_MS ?? '60000', 10) || 60_000,
)
const COINGECKO_MAX_RETRIES = Math.max(
  1,
  Number.parseInt(process.env.TOKEN_INFO_COINGECKO_MAX_RETRIES ?? '3', 10) || 3,
)

type CliArgs = {
  dryRun: boolean
  force: boolean
  fetchCoingecko: boolean
  limit?: number
}

type CoinGeckoStats = {
  attempted: number
  found: number
  notFound: number
  rateLimited: number
}

function parseArgs(): CliArgs {
  const argv = process.argv.slice(2)
  let dryRun = false
  let force = false
  let fetchCoingecko = false
  let limit: number | undefined

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      dryRun = true
      continue
    }
    if (arg === '--force') {
      force = true
      continue
    }
    if (arg === '--fetch-coingecko') {
      fetchCoingecko = true
      continue
    }
    if (arg === '--limit' && argv[i + 1]) {
      limit = Number.parseInt(argv[++i], 10)
      continue
    }
  }

  return { dryRun, force, fetchCoingecko, limit }
}

function loadTokenInfoMap(): Record<string, TokenInfoRpcEntry> {
  if (!fs.existsSync(TOKEN_INFO_FILE)) {
    return {}
  }
  return JSON.parse(fs.readFileSync(TOKEN_INFO_FILE, 'utf-8')) as Record<string, TokenInfoRpcEntry>
}

function writeTokenInfoMap(map: Record<string, TokenInfoRpcEntry>): void {
  const bak = `${TOKEN_INFO_FILE}.bak`
  if (fs.existsSync(TOKEN_INFO_FILE)) {
    fs.copyFileSync(TOKEN_INFO_FILE, bak)
  }
  fs.writeFileSync(TOKEN_INFO_FILE, `${JSON.stringify(map, null, 2)}\n`, 'utf-8')
  console.log(`  已写回 ${path.relative(process.cwd(), TOKEN_INFO_FILE)}（备份 tokenInfoFromRpc.json.bak）`)
}

function needsLogo(entry: TokenInfoRpcEntry, force: boolean): boolean {
  if (force) {
    return true
  }
  return !entry.logoUrl || entry.logoUrl.trim() === ''
}

let coinGeckoLastCallMs = 0

async function waitForCoinGeckoSlot(): Promise<void> {
  const now = Date.now()
  const waitMs = Math.max(0, COINGECKO_MIN_INTERVAL_MS - (now - coinGeckoLastCallMs))
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs))
  }
  coinGeckoLastCallMs = Date.now()
}

async function fetchLogoFromCoinGecko(
  chainId: number,
  address: string,
  stats: CoinGeckoStats,
): Promise<string | undefined> {
  for (let attempt = 0; attempt < COINGECKO_MAX_RETRIES; attempt += 1) {
    await waitForCoinGeckoSlot()
    stats.attempted += 1
    try {
      const info = await getTokenInfoFromCoinGecko(chainId, address, { quiet: true })
      if (info?.logoUrl) {
        stats.found += 1
        return info.logoUrl
      }
      stats.notFound += 1
      return undefined
    } catch (error) {
      if (error instanceof CoinGeckoRateLimitError) {
        stats.rateLimited += 1
        const backoffMs = COINGECKO_RATE_LIMIT_BACKOFF_MS * (attempt + 1)
        console.warn(
          `⚠️  CoinGecko 429，等待 ${Math.round(backoffMs / 1000)}s 后重试 (${attempt + 1}/${COINGECKO_MAX_RETRIES})…`,
        )
        await new Promise((r) => setTimeout(r, backoffMs))
        stats.attempted -= 1
        continue
      }
      stats.notFound += 1
      return undefined
    }
  }
  return undefined
}

export async function enrichTokenInfoFromRpcLogos(args: CliArgs): Promise<{
  total: number
  updatedLocal: number
  updatedCoingecko: number
  stillMissing: number
  coinGecko: CoinGeckoStats
}> {
  const map = loadTokenInfoMap()
  const keys = Object.keys(map)
  let updatedLocal = 0
  let updatedCoingecko = 0
  let stillMissing = 0
  let coingeckoBudget = args.limit ?? Number.POSITIVE_INFINITY
  const coinGecko: CoinGeckoStats = { attempted: 0, found: 0, notFound: 0, rateLimited: 0 }

  if (args.fetchCoingecko) {
    const hasKey = Boolean(process.env.COINGECKO_API_KEY)
    console.log(
      `CoinGecko 批处理: interval=${COINGECKO_MIN_INTERVAL_MS}ms, limit=${Number.isFinite(coingeckoBudget) ? coingeckoBudget : '∞'}, pro-api=${hasKey ? 'yes' : 'no'}`,
    )
  }

  for (const key of keys) {
    const entry = map[key]
    if (!entry || !needsLogo(entry, args.force)) {
      continue
    }

    const parsed = parseTokenInfoRpcKey(key)
    if (!parsed) {
      continue
    }

    const localLogo = resolveProductionLogoUrl(parsed.chainId, parsed.address)
    if (localLogo) {
      entry.logoUrl = localLogo
      updatedLocal += 1
      continue
    }

    if (args.fetchCoingecko && coingeckoBudget > 0) {
      const cgLogo = await fetchLogoFromCoinGecko(parsed.chainId, parsed.address, coinGecko)
      coingeckoBudget -= 1
      if (cgLogo) {
        entry.logoUrl = cgLogo
        updatedCoingecko += 1
        continue
      }
      if (coinGecko.attempted > 0 && coinGecko.attempted % 50 === 0) {
        console.log(
          `  CoinGecko 进度: attempted=${coinGecko.attempted}, found=${coinGecko.found}, notFound=${coinGecko.notFound}, rateLimited=${coinGecko.rateLimited}`,
        )
      }
    }

    stillMissing += 1
  }

  const withLogo = keys.filter((k) => map[k]?.logoUrl).length
  console.log(`✅ enrichTokenInfoFromRpcLogos`)
  console.log(`   总条目: ${keys.length}`)
  console.log(`   本次本地来源新增/覆盖 logoUrl: ${updatedLocal}`)
  console.log(`   本次 CoinGecko 新增/覆盖 logoUrl: ${updatedCoingecko}`)
  if (args.fetchCoingecko) {
    console.log(
      `   CoinGecko 请求: attempted=${coinGecko.attempted}, found=${coinGecko.found}, notFound=${coinGecko.notFound}, rateLimited=${coinGecko.rateLimited}`,
    )
  }
  console.log(`   仍缺 logoUrl: ${stillMissing}`)
  console.log(`   含 logoUrl 合计: ${withLogo}/${keys.length}`)

  if (!args.dryRun && (updatedLocal > 0 || updatedCoingecko > 0)) {
    writeTokenInfoMap(map)
  } else if (args.dryRun) {
    console.log('[dry-run] 未写入文件')
  }

  return {
    total: keys.length,
    updatedLocal,
    updatedCoingecko,
    stillMissing,
    coinGecko,
  }
}

async function main(): Promise<void> {
  if (!fs.existsSync(TOKEN_INFO_FILE)) {
    console.error(`❌ 未找到 ${TOKEN_INFO_FILE}`)
    process.exit(1)
  }
  await enrichTokenInfoFromRpcLogos(parseArgs())
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('enrichTokenInfoFromRpcLogos.ts') ||
  process.argv[1]?.endsWith('enrichTokenInfoFromRpcLogos.js')

if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
