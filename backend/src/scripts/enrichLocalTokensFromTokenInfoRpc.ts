/**
 * 用 tokenInfoFromRpc.json 覆盖 localTokens.json 中的占位符 symbol/name/decimals，
 * 并同步 project.tokens[]、project.name、project.description、market.token（与现有 GraphQL 形状一致）。
 *
 * 前置：先运行 yarn generate:token-info-from-rpc（或 pipeline 中带 RPC 的一步）。
 *
 * Usage:
 *   cd backend && tsx src/scripts/enrichLocalTokensFromTokenInfoRpc.ts
 *   yarn enrich:local-tokens-from-rpc
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  getTokenInfoFromRpcFile,
  isPlaceholderName,
  isPlaceholderSymbol,
  isTrustworthyRpcName,
  isTrustworthyRpcSymbol,
  type TokenInfoRpcEntry,
} from './tokenMetadataFromRpc.js'

const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')

function isEvmAddress(a: string | undefined): boolean {
  return typeof a === 'string' && /^0x[a-f0-9]{40}$/i.test(a.trim())
}

function applyRpcToTokenFields(
  target: Record<string, unknown>,
  rpc: TokenInfoRpcEntry,
  stats: { fieldUpdates: number }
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
  stats: { tokensTouched: number; fieldUpdates: number }
): void {
  const chainId = token.chainId
  const addressLower = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
  if (typeof chainId !== 'number' || !isEvmAddress(addressLower)) {return}

  const rpc = getTokenInfoFromRpcFile(chainId, addressLower)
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

  // TokenMarket 内嵌的 token 快照常与根字段脱节，占位符会残留（例如根已是 DOGE 但 market.token 仍为 TOKEN）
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
    if (t && typeof t === 'object') {enrichOneRootToken(t, stats)}
  }

  const out = isArrayFormat ? tokens : { ...(parsed as object), tokens }
  fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(out, null, 2), 'utf-8')

  console.log(`✅ enrichLocalTokensFromTokenInfoRpc: 已写回 ${LOCAL_TOKENS_FILE}`)
  console.log(`   tokens 条数: ${tokens.length}`)
  console.log(`   至少更新过 1 处字段的 token 数: ${stats.tokensTouched}`)
  console.log(`   字段级更新次数（累计）: ${stats.fieldUpdates}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
