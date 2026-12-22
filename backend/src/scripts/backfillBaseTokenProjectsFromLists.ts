/**
 * Base (8453) localTokens：缺 project 或 project 占位时，用默认 token list + tokenInfoFromRpc 补全，
 * 与 Token.project / getLocalProjectData 期望的 shape 对齐（id、name、logoURI、tokens[] 等）。
 *
 * 前置（与 enrichLocalTokensFromTokenInfoRpc 一致）：
 *   先运行 yarn generate:token-info-from-rpc（或 pipeline 中带 RPC 的一步），
 *   链上 symbol/name/decimals 才会写入 tokenInfoFromRpc.json，本脚本第 2 优先级才能用到准确元数据。
 *
 * 可选：再运行 yarn enrich:local-tokens-from-rpc，把 RPC 结果同步到根字段与 project 子字段（全链占位符）。
 *
 * 数据源优先级（同一字段不覆盖已有可信值）：
 * 1. @laotl5342/default-token-list（build/uniswap-default.tokenlist.json 中 chainId 8453）
 * 2. tokenInfoFromRpc.json（依赖上面的 generate）
 * 3. 根级 token 上已有 symbol/name/decimals
 *
 * Usage:
 *   cd backend && tsx src/scripts/backfillBaseTokenProjectsFromLists.ts           # dry-run
 *   cd backend && tsx src/scripts/backfillBaseTokenProjectsFromLists.ts --write   # 写回 localTokens.json
 *   yarn backfill:base-token-projects
 * 推荐：
 *   yarn backfill:base-token-projects:with-rpc   # generate + 本脚本 --write
 *   yarn backfill:base-token-projects:full       # generate + enrich + 本脚本 --write
 */

import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { getBackendRootDir, getBackendWebDir } from '../utils/runtimePaths.js'
import {
  getTokenInfoFromRpcFile,
  isPlaceholderName,
  isPlaceholderSymbol,
  isTrustworthyRpcName,
  isTrustworthyRpcSymbol,
} from './tokenMetadataFromRpc.js'

const BASE_CHAIN_ID = 8453
const CHAIN_ENUM = 'BASE'
const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')
const TOKEN_INFO_FROM_RPC_FILE = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')

type ListEntry = { name: string; symbol: string; decimals: number; logoURI?: string }

function loadDefaultListBaseMap(): Map<string, ListEntry> {
  const require = createRequire(import.meta.url)
  let listPath: string
  try {
    listPath = require.resolve('@laotl5342/default-token-list')
  } catch {
    listPath = path.join(
      getBackendRootDir(),
      '..',
      'packages',
      'default-token-list',
      'build',
      'uniswap-default.tokenlist.json'
    )
  }
  if (!fs.existsSync(listPath)) {
    console.error(`❌ 未找到 default token list: ${listPath}`)
    process.exit(1)
  }
  const raw = JSON.parse(fs.readFileSync(listPath, 'utf-8')) as { tokens?: unknown[] }
  const tokens = Array.isArray(raw.tokens) ? raw.tokens : []
  const map = new Map<string, ListEntry>()
  for (const t of tokens) {
    if (!t || typeof t !== 'object') {continue}
    const row = t as Record<string, unknown>
    if (row.chainId !== BASE_CHAIN_ID) {continue}
    const addr = typeof row.address === 'string' ? row.address.trim().toLowerCase() : ''
    if (!/^0x[a-f0-9]{40}$/.test(addr)) {continue}
    map.set(addr, {
      name: String(row.name ?? ''),
      symbol: String(row.symbol ?? ''),
      decimals: typeof row.decimals === 'number' && Number.isFinite(row.decimals) ? row.decimals : 18,
      logoURI: typeof row.logoURI === 'string' ? row.logoURI : undefined,
    })
  }
  return map
}

function isEvmAddress(a: string | undefined): boolean {
  return typeof a === 'string' && /^0x[a-f0-9]{40}$/i.test(a.trim())
}

function isBaseToken(token: Record<string, unknown>): boolean {
  if (token.chainId === BASE_CHAIN_ID) {return true}
  const c = token.chain
  if (typeof c === 'string' && c.trim().toUpperCase() === CHAIN_ENUM) {return true}
  return false
}

function hasSelfInProjectTokens(
  project: Record<string, unknown>,
  addressLower: string
): boolean {
  const arr = project.tokens
  if (!Array.isArray(arr)) {return false}
  return arr.some((row) => {
    if (!row || typeof row !== 'object') {return false}
    const a = (row as Record<string, unknown>).address
    return typeof a === 'string' && a.trim().toLowerCase() === addressLower
  })
}

function needsProjectBackfill(token: Record<string, unknown>, addressLower: string): boolean {
  const proj = token.project
  if (!proj || typeof proj !== 'object') {return true}
  const p = proj as Record<string, unknown>
  const id = String(p.id ?? '').trim()
  if (!id || id === 'token') {return true}
  if (isPlaceholderName(String(p.name ?? ''))) {return true}
  if (!hasSelfInProjectTokens(p, addressLower)) {return true}
  const logo =
    (typeof p.logoURI === 'string' && p.logoURI.trim() !== '') ||
    (token.logoURI && String(token.logoURI).trim() !== '')
  if (!logo) {return true}
  return false
}

function pickName(
  list: ListEntry | undefined,
  rpc: { name: string } | undefined,
  token: Record<string, unknown>
): string | undefined {
  if (list?.name && isTrustworthyRpcName(list.name)) {return list.name}
  if (rpc && isTrustworthyRpcName(rpc.name)) {return rpc.name}
  const n = token.name
  if (typeof n === 'string' && isTrustworthyRpcName(n)) {return n}
  return undefined
}

function pickSymbol(
  list: ListEntry | undefined,
  rpc: { symbol: string } | undefined,
  token: Record<string, unknown>
): string | undefined {
  if (list?.symbol && isTrustworthyRpcSymbol(list.symbol)) {return list.symbol}
  if (rpc && isTrustworthyRpcSymbol(rpc.symbol)) {return rpc.symbol}
  const s = token.symbol
  if (typeof s === 'string' && isTrustworthyRpcSymbol(s)) {return s}
  return undefined
}

function pickDecimals(
  list: ListEntry | undefined,
  rpc: { decimals: number } | undefined,
  token: Record<string, unknown>
): number | undefined {
  if (list && Number.isFinite(list.decimals)) {return list.decimals}
  if (rpc && typeof rpc.decimals === 'number' && Number.isFinite(rpc.decimals)) {return rpc.decimals}
  const d = token.decimals
  if (typeof d === 'number' && Number.isFinite(d)) {return d}
  return undefined
}

function backfillOne(
  token: Record<string, unknown>,
  listByAddr: Map<string, ListEntry>,
  stats: { updated: number; skippedOk: number; noSource: number }
): boolean {
  const addressLower =
    typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
  if (!isEvmAddress(addressLower) || !isBaseToken(token)) {
    return false
  }

  if (!needsProjectBackfill(token, addressLower)) {
    stats.skippedOk += 1
    return false
  }

  const listEntry = listByAddr.get(addressLower)
  const rpc = getTokenInfoFromRpcFile(BASE_CHAIN_ID, addressLower)
  const name = pickName(listEntry, rpc, token)
  const symbol = pickSymbol(listEntry, rpc, token)
  const decimals = pickDecimals(listEntry, rpc, token)

  if (!name && !symbol && !listEntry && !rpc) {
    stats.noSource += 1
    return false
  }

  let p = token.project
  if (!p || typeof p !== 'object') {
    p = {}
    token.project = p
  }
  const project = p as Record<string, unknown>

  const stableId = `${CHAIN_ENUM}:${addressLower}`
  const pid = String(project.id ?? '').trim()
  if (!pid || pid === 'token' || !pid.includes(':')) {
    project.id = stableId
  }

  if (isPlaceholderName(String(project.name ?? '')) && name) {
    project.name = name
  } else if (!project.name && name) {
    project.name = name
  }

  if (typeof project.safetyLevel !== 'string' || !project.safetyLevel) {
    project.safetyLevel = 'VERIFIED'
  }
  if (project.isSpam !== true) {
    project.isSpam = false
  }

  const logoFromList = listEntry?.logoURI
  if (logoFromList && typeof project.logoURI !== 'string') {
    project.logoURI = logoFromList
  }
  if (logoFromList && typeof token.logoURI !== 'string') {
    token.logoURI = logoFromList
  }

  const desc = project.description
  if (
    (desc == null || String(desc).trim() === '' || /^Token 0x/i.test(String(desc))) &&
    name
  ) {
    project.description = `${name} is a cryptocurrency token on Base`
  }

  const tw = project.twitterName
  if ((tw == null || String(tw).trim() === '') && symbol) {
    project.twitterName = symbol
  }

  const sym = symbol ?? (typeof token.symbol === 'string' ? token.symbol : 'TOKEN')
  const nm = name ?? (typeof token.name === 'string' ? token.name : sym)
  const dec = decimals ?? 18

  if (isPlaceholderSymbol(String(token.symbol ?? '')) && isTrustworthyRpcSymbol(sym)) {
    token.symbol = sym
  }
  if (isPlaceholderName(String(token.name ?? '')) && isTrustworthyRpcName(nm)) {
    token.name = nm
  }
  if (typeof token.decimals !== 'number' && Number.isFinite(dec)) {
    token.decimals = dec
  }

  const selfRow = {
    chain: CHAIN_ENUM,
    address: addressLower,
    symbol: sym,
    name: nm,
    decimals: dec,
  }

  const existing = Array.isArray(project.tokens) ? [...(project.tokens as unknown[])] : []
  const filtered = existing.filter((row) => {
    if (!row || typeof row !== 'object') {return true}
    const a = (row as Record<string, unknown>).address
    return !(typeof a === 'string' && a.trim().toLowerCase() === addressLower)
  })
  project.tokens = [selfRow, ...filtered]

  stats.updated += 1
  return true
}

async function main(): Promise<void> {
  const write = process.argv.includes('--write')
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ 未找到 ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  if (!fs.existsSync(TOKEN_INFO_FROM_RPC_FILE)) {
    console.warn(
      '⚠️  未找到 tokenInfoFromRpc.json。链上元数据更准确时，请先运行 yarn generate:token-info-from-rpc（与 enrich:local-tokens-from-rpc 前置一致），或 yarn backfill:base-token-projects:with-rpc / yarn backfill:base-token-projects:full。'
    )
  }

  const listByAddr = loadDefaultListBaseMap()
  console.log(`📋 default token list Base 条目: ${listByAddr.size}`)

  const raw = fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8')
  const parsed = JSON.parse(raw) as unknown
  const isArrayFormat = Array.isArray(parsed)
  const tokens: Record<string, unknown>[] = isArrayFormat
    ? (parsed as Record<string, unknown>[])
    : (((parsed as { tokens?: unknown }).tokens ?? []) as Record<string, unknown>[])

  if (!Array.isArray(tokens)) {
    console.error('❌ localTokens.json 格式无效（需为数组或 { tokens: [] }）')
    process.exit(1)
  }

  const stats = { updated: 0, skippedOk: 0, noSource: 0 }
  let baseSeen = 0
  for (const t of tokens) {
    if (!t || typeof t !== 'object') {continue}
    if (isBaseToken(t)) {baseSeen += 1}
    backfillOne(t, listByAddr, stats)
  }

  console.log(`🔎 Base 相关 token 行数: ${baseSeen}`)
  console.log(`   已补全/增强 project: ${stats.updated}`)
  console.log(`   已足够跳过: ${stats.skippedOk}`)
  console.log(`   无 list/RPC/根字段可用: ${stats.noSource}`)

  if (write) {
    const out = isArrayFormat ? tokens : { ...(parsed as object), tokens }
    fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(out, null, 2), 'utf-8')
    console.log(`✅ 已写回 ${LOCAL_TOKENS_FILE}`)
  } else {
    console.log('ℹ️  dry-run：加 --write 写回文件')
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
