/**
 * 将旧版 subgraph 导出的 v2pools.json（极简字段、多为以太坊主网）合并进 localPools.json。
 *
 * - 输出形状与 generateLocalPoolsData 的 V2 条目一致（LocalPoolDataSource，protocolVersion V2）。
 * - 缺 reserve0/reserve1、volumeUSD、reserveUSD 等时填 0；若有 reserveETH / trackedReserveETH 写入 totalValueLockedETH（数字）。
 * - 默认仅从 localTokens.json（同 chainId）补全 token 的 decimals/name；找不到则用 decimals 18、name 空串。
 * - 去重：同一 chainId + pool address 已在 localPools 中存在任意协议版本则跳过（不覆盖）。
 *
 * Usage（在 backend 目录）:
 *   npx tsx src/scripts/mergeV2PoolsIntoLocalPools.ts
 *   npx tsx src/scripts/mergeV2PoolsIntoLocalPools.ts --write
 *   npx tsx src/scripts/mergeV2PoolsIntoLocalPools.ts --write --backup
 *   npx tsx src/scripts/mergeV2PoolsIntoLocalPools.ts --v2pools path/to/v2pools.json --local-pools path/to/localPools.json
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { sanitizeAddress, isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { Chain } from '../types/chain.js'
import { Currency as CurrencyEnum, TokenStandard } from '../types/graphql.js'
import type { LocalPoolDataSource, PoolToken } from '../types/dataSource.types.js'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'

interface LegacyV2TokenRef {
  id: string
  symbol?: string
}

interface LegacyV2Pool {
  id: string
  reserveETH?: number
  trackedReserveETH?: number
  totalSupply?: number
  token0: LegacyV2TokenRef
  token1: LegacyV2TokenRef
}

type TokenMeta = { decimals: number; name: string; symbol: string }

function parseArgs(argv: string[]): {
  write: boolean
  backup: boolean
  chainId: number
  chain: Chain
  v2poolsPath: string
  localPoolsPath: string
  localTokensPath: string
  skipTokenEnrichment: boolean
} {
  const write = argv.includes('--write')
  const backup = argv.includes('--backup')
  const skipTokenEnrichment = argv.includes('--skip-token-enrichment')

  let chainId = 1
  let chain = Chain.Ethereum
  const web = getBackendWebDir()
  let v2poolsPath = path.join(web, 'v2pools.json')
  let localPoolsPath = path.join(web, 'localPools.json')
  let localTokensPath = path.join(web, 'localTokens.json')

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--chain-id' && argv[i + 1]) {
      chainId = Number(argv[++i])
      if (!Number.isFinite(chainId)) {
        throw new Error(`Invalid --chain-id`)
      }
    } else if (a === '--chain' && argv[i + 1]) {
      const v = argv[++i] as Chain
      if (!Object.values(Chain).includes(v)) {
        throw new Error(`Invalid --chain ${v}`)
      }
      chain = v
    } else if (a === '--v2pools' && argv[i + 1]) {
      v2poolsPath = path.resolve(argv[++i])
    } else if (a === '--local-pools' && argv[i + 1]) {
      localPoolsPath = path.resolve(argv[++i])
    } else if (a === '--local-tokens' && argv[i + 1]) {
      localTokensPath = path.resolve(argv[++i])
    }
  }

  return {
    write,
    backup,
    chainId,
    chain,
    v2poolsPath,
    localPoolsPath,
    localTokensPath,
    skipTokenEnrichment,
  }
}

function normalizePoolAddress(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  const s = sanitizeAddress(raw.trim())
  return s ? s.toLowerCase() : null
}

function normalizeTokenRef(tokenId: string, chain: Chain, chainId: number): { address: string; standard: TokenStandard } | null {
  let addr = tokenId.includes(':') ? tokenId.split(':')[1]! : tokenId
  addr = addr.trim()
  if (!addr) return null
  if (isNativeTokenAddress(addr)) {
    return { address: getNativeAddress(chain), standard: TokenStandard.Native }
  }
  const s = sanitizeAddress(addr)
  if (!s) return null
  return { address: s.toLowerCase(), standard: TokenStandard.Erc20 }
}

function metaKey(chainId: number, address: string): string {
  return `${chainId}:${address.toLowerCase()}`
}

function loadTokenMetaByChain(localTokensPath: string, chainId: number): Map<string, TokenMeta> {
  const map = new Map<string, TokenMeta>()
  if (!fs.existsSync(localTokensPath)) {
    return map
  }
  const raw = JSON.parse(fs.readFileSync(localTokensPath, 'utf8')) as Array<{
    chainId?: number
    address?: string
    decimals?: number
    name?: string
    symbol?: string
  }>
  if (!Array.isArray(raw)) return map
  for (const t of raw) {
    if (t.chainId !== chainId) continue
    const addr = String(t.address ?? '').toLowerCase()
    if (!addr || !/^0x[a-f0-9]{40}$/.test(addr)) continue
    map.set(metaKey(chainId, addr), {
      decimals: typeof t.decimals === 'number' && Number.isFinite(t.decimals) ? t.decimals : 18,
      name: typeof t.name === 'string' ? t.name : '',
      symbol: typeof t.symbol === 'string' ? t.symbol : '',
    })
  }
  return map
}

function buildPoolToken(
  ref: LegacyV2TokenRef,
  chain: Chain,
  chainId: number,
  tokenMeta: Map<string, TokenMeta>,
): PoolToken | null {
  const norm = normalizeTokenRef(ref.id, chain, chainId)
  if (!norm) return null
  const meta = tokenMeta.get(metaKey(chainId, norm.address))
  const symbol = (meta?.symbol && meta.symbol.length > 0 ? meta.symbol : ref.symbol) || ''
  return {
    __typename: 'Token',
    id: `${chainId}:${norm.address}`,
    address: norm.address,
    chain,
    decimals: meta?.decimals ?? 18,
    name: meta?.name ?? '',
    symbol,
    standard: norm.standard,
  }
}

/** 供测试或复用：将一条 legacy 记录转为 LocalPoolDataSource；失败返回 null */
export function legacyV2PoolToLocalPool(
  pair: LegacyV2Pool,
  options: {
    chain: Chain
    chainId: number
    tokenMeta: Map<string, TokenMeta>
    updatedAt: number
  },
): LocalPoolDataSource | null {
  const { chain, chainId, tokenMeta, updatedAt } = options
  const poolAddress = normalizePoolAddress(pair.id)
  if (!poolAddress) return null

  const token0 = buildPoolToken(pair.token0, chain, chainId, tokenMeta)
  const token1 = buildPoolToken(pair.token1, chain, chainId, tokenMeta)
  if (!token0 || !token1) return null

  const reserveETH = Number(pair.trackedReserveETH ?? pair.reserveETH ?? 0)
  const reserveETHNum = Number.isFinite(reserveETH) ? reserveETH : 0

  return {
    context: {},
    id: poolAddress,
    address: poolAddress,
    chain,
    chainId,
    protocolVersion: 'V2',
    token0,
    token1,
    token0Supply: '0',
    token1Supply: '0',
    totalLiquidity: '0',
    txCount: 0,
    volumeUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_volumeUSD`,
      value: 0,
      currency: CurrencyEnum.Usd,
    },
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_tvlUSD`,
      value: 0,
      currency: CurrencyEnum.Usd,
    },
    totalValueLockedETH: reserveETHNum,
    reserveUSD: 0,
    reserve0: '0',
    reserve1: '0',
    createdAt: updatedAt,
    createdAtTimestamp: updatedAt,
    updatedAt,
  }
}

function occupancyKey(chainId: number, poolAddress: string): string {
  return `${chainId}:${poolAddress.toLowerCase()}`
}

function main(): void {
  const opts = parseArgs(process.argv)

  if (!fs.existsSync(opts.v2poolsPath)) {
    console.error(`v2pools file not found: ${opts.v2poolsPath}`)
    process.exit(1)
  }
  if (!fs.existsSync(opts.localPoolsPath)) {
    console.error(`localPools file not found: ${opts.localPoolsPath}`)
    process.exit(1)
  }

  const legacyRaw = JSON.parse(fs.readFileSync(opts.v2poolsPath, 'utf8')) as unknown
  if (!Array.isArray(legacyRaw)) {
    console.error('v2pools.json must be a JSON array')
    process.exit(1)
  }

  const existing = JSON.parse(fs.readFileSync(opts.localPoolsPath, 'utf8')) as LocalPoolDataSource[]
  if (!Array.isArray(existing)) {
    console.error('localPools.json must be a JSON array')
    process.exit(1)
  }

  const occupied = new Set<string>()
  for (const p of existing) {
    if (p.chainId !== opts.chainId) continue
    const addr = normalizePoolAddress(p.address ?? p.id)
    if (addr) occupied.add(occupancyKey(opts.chainId, addr))
  }

  const tokenMeta = opts.skipTokenEnrichment ? new Map<string, TokenMeta>() : loadTokenMetaByChain(opts.localTokensPath, opts.chainId)

  const now = getCurrentUnixTimestamp()
  const appended: LocalPoolDataSource[] = []
  let skippedOccupied = 0
  let skippedInvalid = 0

  for (const row of legacyRaw as LegacyV2Pool[]) {
    const poolAddress = normalizePoolAddress(row?.id)
    if (!poolAddress) {
      skippedInvalid++
      continue
    }
    if (occupied.has(occupancyKey(opts.chainId, poolAddress))) {
      skippedOccupied++
      continue
    }

    const local = legacyV2PoolToLocalPool(row, {
      chain: opts.chain,
      chainId: opts.chainId,
      tokenMeta,
      updatedAt: now,
    })
    if (!local) {
      skippedInvalid++
      continue
    }
    occupied.add(occupancyKey(opts.chainId, poolAddress))
    appended.push(local)
  }

  const merged = existing.concat(appended)

  console.log(
    JSON.stringify(
      {
        chain: opts.chain,
        chainId: opts.chainId,
        legacyPairs: legacyRaw.length,
        existingPools: existing.length,
        appended: appended.length,
        skippedOccupied,
        skippedInvalid,
        mergedTotal: merged.length,
        write: opts.write,
      },
      null,
      2,
    ),
  )

  if (!opts.write) {
    console.log('\nDry run only. Re-run with --write to update localPools.json (optional --backup).')
    return
  }

  if (opts.backup) {
    const bak = `${opts.localPoolsPath}.bak.${Date.now()}`
    fs.copyFileSync(opts.localPoolsPath, bak)
    console.log(`Backup: ${bak}`)
  }

  fs.writeFileSync(opts.localPoolsPath, JSON.stringify(merged, null, 2), 'utf8')
  console.log(`Wrote ${opts.localPoolsPath}`)
}

const thisFile = path.normalize(fileURLToPath(import.meta.url))
const entry = process.argv[1] ? path.normalize(path.resolve(process.argv[1])) : ''
if (entry && (entry === thisFile || entry.replace(/\\/g, '/').endsWith('mergeV2PoolsIntoLocalPools.ts'))) {
  main()
}
