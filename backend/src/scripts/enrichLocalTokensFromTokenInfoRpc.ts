/**
 * 用 tokenInfoFromRpc.json + 官方 chainified token list 覆盖 localTokens.json 中的占位符 symbol/name/decimals，
 * 并同步 project.tokens[]、project.name、project.description、market.token（与现有 GraphQL 形状一致）。
 *
 * 元数据优先级（与 generateTokenInfoFromRpc / 上游官方 pipeline 一致）：
 * 1. tokenInfoFromRpc.json（链上 RPC 缓存）
 * 2. tokenlist 同链 chainId+address
 * 3. tokenlist 跨链同地址（桥接 token）
 * 4. localTokens 同地址可信条目
 *
 * 前置：先运行 yarn generate:token-info-from-rpc（或 yarn refresh:local-token-metadata）。
 * RPC：占位符链上补齐依赖 Universe 各链 RPC（RPC_URL_<chainId>）；运行 yarn print:rpc-urls 检查配置。
 *
 * Usage:
 *   cd backend && tsx src/scripts/enrichLocalTokensFromTokenInfoRpc.ts
 *   yarn enrich:local-tokens-from-rpc
 */

import fs from 'fs'
import path from 'path'
import { ALL_CHAIN_IDS } from '../constants/chainAddresses.js'
import { ChainId } from '../types/tradingApi.js'
import { getRpcUrl } from '../utils/rpc.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  collectPlaceholderTokensFromLocalTokens,
  getTokenInfoFromRpcFile,
  getTokenInfoFromTokenList,
  getTokenInfoFromTokenListByAddress,
  getTokenInfoFromLocalTokensByAddress,
  isLowQualityTokenInfoRpcEntry,
  isPlaceholderName,
  isPlaceholderSymbol,
  isTrustworthyRpcName,
  isTrustworthyRpcSymbol,
  tokenInfoRpcKey,
  type TokenInfoRpcEntry,
} from './tokenMetadataFromRpc.js'

const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')

function isEvmAddress(a: string | undefined): boolean {
  return typeof a === 'string' && /^0x[a-f0-9]{40}$/i.test(a.trim())
}

/**
 * 生产标准元数据解析：显式按优先级使用各数据源（与上游 token list + RPC 文件 pipeline 对齐）。
 */
function resolveMetadataForEnrich(chainId: number, address: string): TokenInfoRpcEntry | undefined {
  const addressLower = address.trim().toLowerCase()

  const fromRpc = getTokenInfoFromRpcFile(chainId, addressLower)
  if (fromRpc && !isLowQualityTokenInfoRpcEntry(fromRpc)) {
    return fromRpc
  }

  const fromSameChainList = getTokenInfoFromTokenList(chainId, addressLower)
  if (fromSameChainList && !isLowQualityTokenInfoRpcEntry(fromSameChainList)) {
    return fromSameChainList
  }

  const fromCrossChainList = getTokenInfoFromTokenListByAddress(addressLower)
  if (fromCrossChainList && !isLowQualityTokenInfoRpcEntry(fromCrossChainList)) {
    return fromCrossChainList
  }

  const fromLocalSibling = getTokenInfoFromLocalTokensByAddress(addressLower)
  if (fromLocalSibling && !isLowQualityTokenInfoRpcEntry(fromLocalSibling)) {
    return fromLocalSibling
  }

  return undefined
}

function reportUniverseEvmRpcCoverage(placeholderChains: number[]): void {
  const chainsToCheck = new Set<number>([...ALL_CHAIN_IDS, ...placeholderChains])
  const missing: number[] = []
  for (const chainId of chainsToCheck) {
    if (chainId === ChainId._101) {
      continue
    }
    if (!getRpcUrl(chainId)) {
      missing.push(chainId)
    }
  }
  if (missing.length === 0) {
    return
  }
  console.warn(`⚠️  以下 Universe EVM 链缺少 RPC 配置: ${missing.join(', ')}`)
  console.warn('   请配置 RPC_URL_<chainId> 或 QuickNode；运行 yarn print:rpc-urls 查看有序 RPC 列表。')
}

function applyRpcToTokenFields(
  target: Record<string, unknown>,
  rpc: TokenInfoRpcEntry,
  stats: { fieldUpdates: number },
): boolean {
  const origSym = String(target.symbol ?? '')
  const origName = String(target.name ?? '')
  const needs = isPlaceholderSymbol(origSym) || isPlaceholderName(origName)
  if (!needs) {return false}

  let changed = false

  if (isPlaceholderSymbol(origSym) && isTrustworthyRpcSymbol(rpc.symbol)) {
    target.symbol = rpc.symbol
    stats.fieldUpdates += 1
    changed = true
  }
  if (isPlaceholderName(origName) && isTrustworthyRpcName(rpc.name)) {
    target.name = rpc.name
    stats.fieldUpdates += 1
    changed = true
  }
  if (
    typeof rpc.decimals === 'number' &&
    Number.isFinite(rpc.decimals) &&
    (isPlaceholderSymbol(origSym) || isPlaceholderName(origName)) &&
    target.decimals !== rpc.decimals
  ) {
    target.decimals = rpc.decimals
    stats.fieldUpdates += 1
    changed = true
  }

  return changed
}

function enrichOneRootToken(
  token: Record<string, unknown>,
  stats: { tokensTouched: number; fieldUpdates: number },
): void {
  const chainId = token.chainId
  const addressLower = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
  if (typeof chainId !== 'number' || !isEvmAddress(addressLower)) {return}

  const rpc = resolveMetadataForEnrich(chainId, addressLower)
  if (!rpc) {return}

  let touched = false

  if (applyRpcToTokenFields(token, rpc, stats)) {
    touched = true
  }

  const proj = token.project
  if (proj && typeof proj === 'object' && proj !== null) {
    const p = proj as Record<string, unknown>
    let projectMetaFixed = false

    if (String(p.id ?? '') === 'token' && isTrustworthyRpcSymbol(String(token.symbol ?? ''))) {
      const nextId = String(token.symbol).toLowerCase().replace(/[^a-z0-9]/g, '')
      if (nextId && nextId !== 'token') {
        p.id = nextId
        stats.fieldUpdates += 1
        touched = true
      }
    }

    if (isPlaceholderName(String(p.name ?? '')) && isTrustworthyRpcName(rpc.name)) {
      p.name = rpc.name
      stats.fieldUpdates += 1
      touched = true
      projectMetaFixed = true
    }

    const desc = p.description
    if (typeof desc === 'string' && /^Token 0x/i.test(desc) && isTrustworthyRpcName(rpc.name)) {
      p.description = `${rpc.name} is a cryptocurrency token on chain ${chainId}`
      stats.fieldUpdates += 1
      touched = true
      projectMetaFixed = true
    }

    const twitterName = p.twitterName
    if (
      projectMetaFixed &&
      (twitterName == null || String(twitterName).trim() === '') &&
      isTrustworthyRpcSymbol(rpc.symbol)
    ) {
      p.twitterName = rpc.symbol
      stats.fieldUpdates += 1
      touched = true
    }

    const nested = p.tokens
    if (Array.isArray(nested)) {
      for (const pt of nested) {
        if (!pt || typeof pt !== 'object') {continue}
        const row = pt as Record<string, unknown>
        const ptAddr = typeof row.address === 'string' ? row.address.trim().toLowerCase() : ''
        if (ptAddr !== addressLower) {continue}
        if (applyRpcToTokenFields(row, rpc, stats)) {
          touched = true
        }
      }
    }
  }

  const market = token.market
  if (market && typeof market === 'object' && market !== null) {
    const m = market as Record<string, unknown>
    const embedded = m.token
    if (embedded && typeof embedded === 'object') {
      const et = embedded as Record<string, unknown>
      const etAddr = typeof et.address === 'string' ? et.address.trim().toLowerCase() : ''
      if (etAddr === addressLower && applyRpcToTokenFields(et, rpc, stats)) {
        touched = true
      }
    }
  }

  if (touched) {stats.tokensTouched += 1}
}

async function main(): Promise<void> {
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ 未找到 ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  const placeholders = collectPlaceholderTokensFromLocalTokens(LOCAL_TOKENS_FILE)
  const placeholderKeys = new Set(placeholders.map((p) => tokenInfoRpcKey(p.chainId, p.address)))
  reportUniverseEvmRpcCoverage(placeholders.map((p) => p.chainId))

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

  const stats = { tokensTouched: 0, fieldUpdates: 0 }
  for (const t of tokens) {
    if (!t || typeof t !== 'object') {continue}
    const chainId = t.chainId
    const addressLower = typeof t.address === 'string' ? t.address.trim().toLowerCase() : ''
    if (typeof chainId !== 'number' || !isEvmAddress(addressLower)) {continue}
    if (!placeholderKeys.has(tokenInfoRpcKey(chainId, addressLower))) {
      continue
    }
    enrichOneRootToken(t, stats)
  }

  const out = isArrayFormat ? tokens : { ...(parsed as object), tokens }
  fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(out, null, 2), 'utf-8')

  console.log(`✅ enrichLocalTokensFromTokenInfoRpc: 已写回 ${LOCAL_TOKENS_FILE}`)
  console.log(`   tokens 条数: ${tokens.length}`)
  console.log(`   占位符待处理: ${placeholderKeys.size}`)
  console.log(`   至少更新过 1 处字段的 token 数: ${stats.tokensTouched}`)
  console.log(`   字段级更新次数（累计）: ${stats.fieldUpdates}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
