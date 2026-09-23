/**
 * Refresh metadata for a single token address into tokenInfoFromRpc.json
 * (tokenlist → RPC → CoinGecko → cross-chain probe). Use when a pool token was
 * pruned as placeholder junk but you still want to cache trustworthy metadata.
 *
 * Usage:
 *   yarn refresh:token-info-for-address --chain-id 137 0x8806926ab68eb5a7b909dcaf6fdbe5d93271d6e2
 *   yarn refresh:token-info-for-address --chain-id 1 0x... --symbol UQC --name "Uquid Coin" --decimals 18
 *   yarn refresh:token-info-for-address --chain-id 137 0x... --dry-run
 *   yarn refresh:token-info-for-address --chain-id 137 0x... --write-local-tokens
 *
 * Manual tokenlist path: add to src/web/tokenlist.json, then re-run without --symbol/--name.
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { refreshTokenMetadataFromNetwork } from './generateTokenInfoFromRpc.js'
import {
  isLowQualityTokenInfoRpcEntry,
  repairTokenInfoRpcEntry,
  resolveCompliantOfficialTokenMetadata,
  tokenInfoRpcKey,
  type TokenInfoRpcEntry,
} from './tokenMetadataFromRpc.js'

const TOKEN_INFO_FILE = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')
const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')

type CliArgs = {
  chainId: number
  address: string
  symbol?: string
  name?: string
  decimals?: number
  dryRun: boolean
  writeLocalTokens: boolean
}

function parseArgs(): CliArgs {
  const argv = process.argv.slice(2)
  let chainId: number | undefined
  let address: string | undefined
  let symbol: string | undefined
  let name: string | undefined
  let decimals: number | undefined
  let dryRun = false
  let writeLocalTokens = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--chain-id' && argv[i + 1]) {
      chainId = Number.parseInt(argv[++i], 10)
      continue
    }
    if (arg === '--symbol' && argv[i + 1]) {
      symbol = argv[++i]
      continue
    }
    if (arg === '--name' && argv[i + 1]) {
      name = argv[++i]
      continue
    }
    if (arg === '--decimals' && argv[i + 1]) {
      decimals = Number.parseInt(argv[++i], 10)
      continue
    }
    if (arg === '--dry-run') {
      dryRun = true
      continue
    }
    if (arg === '--write-local-tokens') {
      writeLocalTokens = true
      continue
    }
    if (!arg.startsWith('--') && !address) {
      address = arg
      continue
    }
    if (!arg.startsWith('--') && !chainId && /^\d+$/.test(arg)) {
      chainId = Number.parseInt(arg, 10)
    }
  }

  if (chainId == null || !Number.isFinite(chainId) || !address) {
    console.error(
      'Usage: yarn refresh:token-info-for-address --chain-id <id> <0x-address> [--symbol S] [--name N] [--decimals D] [--dry-run] [--write-local-tokens]',
    )
    process.exit(1)
  }

  return {
    chainId,
    address: address.trim().toLowerCase(),
    symbol,
    name,
    decimals,
    dryRun,
    writeLocalTokens,
  }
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

function patchLocalTokens(chainId: number, address: string, entry: TokenInfoRpcEntry): boolean {
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    return false
  }
  const raw = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8')) as unknown
  const isArrayFormat = Array.isArray(raw)
  const tokens = isArrayFormat
    ? (raw as Array<Record<string, unknown>>)
    : (((raw as { tokens?: unknown[] }).tokens ?? []) as Array<Record<string, unknown>>)
  const idx = tokens.findIndex(
    (t) => t.chainId === chainId && String(t.address ?? '').toLowerCase() === address,
  )
  if (idx < 0) {
    console.log('  localTokens.json 中无此 token，跳过写回')
    return false
  }
  tokens[idx].symbol = entry.symbol
  tokens[idx].name = entry.name
  tokens[idx].decimals = entry.decimals
  const out = isArrayFormat ? tokens : { ...(raw as object), tokens }
  const bak = `${LOCAL_TOKENS_FILE}.bak`
  fs.copyFileSync(LOCAL_TOKENS_FILE, bak)
  fs.writeFileSync(LOCAL_TOKENS_FILE, `${JSON.stringify(out, null, 2)}\n`, 'utf-8')
  console.log(`  已更新 localTokens.json（备份 localTokens.json.bak）`)
  return true
}

export async function refreshTokenInfoForAddress(args: CliArgs): Promise<TokenInfoRpcEntry | null> {
  const { chainId, address, symbol, name, decimals, dryRun, writeLocalTokens } = args
  const key = tokenInfoRpcKey(chainId, address)

  console.log(`🔎 ${key}`)

  let entry: TokenInfoRpcEntry | null = null
  let source = 'manual'

  if (symbol && name) {
    entry = repairTokenInfoRpcEntry({
      decimals: decimals ?? 18,
      symbol,
      name,
    })
    if (!entry) {
      console.error('❌ 手动 symbol/name 未通过 TokenInfo 校验')
      return null
    }
  } else {
    const official = resolveCompliantOfficialTokenMetadata(chainId, address)
    if (official) {
      entry = official
      source = 'tokenlist'
      console.log(`  ✓ tokenlist: ${entry.symbol} / ${entry.name}`)
    } else {
      const fetched = await refreshTokenMetadataFromNetwork(chainId, address)
      if (fetched.ok) {
        entry = fetched.data
        source = fetched.source
        console.log(`  ✓ ${fetched.source}: ${entry.symbol} / ${entry.name}`)
      } else {
        console.error(`  ✗ 网络解析失败: ${fetched.error}`)
        console.error('  提示: 使用 --symbol / --name / --decimals 手动写入，或加入 src/web/tokenlist.json')
        return null
      }
    }
  }

  if (isLowQualityTokenInfoRpcEntry(entry)) {
    console.error('❌ 解析结果仍为占位符，未写入')
    return null
  }

  const existing = loadTokenInfoMap()[key]
  if (existing) {
    console.log(`  现有: ${existing.symbol} / ${existing.name}`)
  }
  console.log(`  将写入: ${entry.symbol} / ${entry.name} (decimals=${entry.decimals}, source=${source})`)

  if (dryRun) {
    console.log('[dry-run] 未写入文件')
    return entry
  }

  const map = loadTokenInfoMap()
  map[key] = entry
  writeTokenInfoMap(map)
  if (writeLocalTokens) {
    patchLocalTokens(chainId, address, entry)
  }
  console.log('✅ 完成')
  return entry
}

async function main(): Promise<void> {
  const args = parseArgs()
  const entry = await refreshTokenInfoForAddress(args)
  if (!entry) {
    process.exit(1)
  }
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('refreshTokenInfoForAddress.ts') ||
  process.argv[1]?.endsWith('refreshTokenInfoForAddress.js')

if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
