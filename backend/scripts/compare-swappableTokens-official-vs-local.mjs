#!/usr/bin/env node
/**
 * Compare GET /v1/swappable_tokens: official gateway vs local backend.
 *
 * Usage (repo root):
 *   yarn workspace backend compare:swappableTokens
 *
 * Env:
 *   OFFICIAL_TRADING_API_BASE (default https://interface.gateway.uniswap.org; NOT UNISWAP_API_BASE — that is local proxy in .env.defaults)
 *   UNISWAP_API_KEY / REACT_APP_TRADING_API_KEY (x-api-key; required for live official gateway)
 *   LOCAL_TRADING_API_URL (default http://127.0.0.1:4000/api/trading)
 */
import axios from 'axios'
import { config } from 'dotenv'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const NATIVE = '0x0000000000000000000000000000000000000000'
const DEFAULT_QUERY = { tokenIn: NATIVE, tokenInChainId: 1 }

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '../..')
config({ path: join(repoRoot, '.env.defaults'), override: false })
config({ path: join(repoRoot, 'backend', '.env'), override: false })
config({ path: join(repoRoot, '.env'), override: false })

const OFFICIAL_BASE = (
  process.env.OFFICIAL_TRADING_API_BASE ||
  process.env.OFFICIAL_SWAPPABLE_TOKENS_BASE ||
  'https://interface.gateway.uniswap.org'
).replace(/\/$/, '')
const LOCAL_BASE = (
  process.env.LOCAL_TRADING_API_URL || 'http://127.0.0.1:4000/api/trading'
).replace(/\/$/, '')
const OFFICIAL_KEY = (
  process.env.UNISWAP_API_KEY ||
  process.env.REACT_APP_TRADING_API_KEY ||
  ''
).trim()
const OFFICIAL_ORIGIN = process.env.OFFICIAL_TRADING_API_ORIGIN || 'https://app.uniswap.org'
const TMP_OFFICIAL = join(__dirname, '.tmp-official-swappableTokens.json')
const TMP_LOCAL = join(__dirname, '.tmp-local-swappableTokens.json')

function shapeOf(value, depth = 0) {
  if (depth > 8) return '…'
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return `[${shapeOf(value[0], depth + 1)}]`
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((k) => `${k}:${shapeOf(value[k], depth + 1)}`).join(',')}}`
  }
  return typeof value
}

function summarizeTokens(tokens) {
  const list = tokens ?? []
  const nativeAddr = NATIVE.toLowerCase()
  const natives = list.filter((t) => (t.address || '').toLowerCase() === nativeAddr)
  const bridgedNonNative = list.filter((t) => (t.address || '').toLowerCase() !== nativeAddr)
  const erc20OnMainnet = list.filter(
    (t) => t.chainId === 1 && (t.address || '').toLowerCase() !== nativeAddr,
  )
  const chainIds = [...new Set(list.map((t) => t.chainId))].sort((a, b) => a - b)
  const overflowBadge = list.length > 5 ? list.length - 5 + 1 : 0

  return {
    count: list.length,
    uniqueChains: chainIds.length,
    nativeCount: natives.length,
    bridgedCanonicalCount: bridgedNonNative.length,
    mainnetErc20Count: erc20OnMainnet.length,
    horizontalOverflowBadge: overflowBadge,
    chainIds,
    first12: list.slice(0, 12).map((t) => ({
      chainId: t.chainId,
      symbol: t.symbol,
      address: (t.address || '').slice(0, 14),
      logo: t.project?.logo?.url ? 'yes' : 'no',
    })),
    tokenShape: shapeOf(list[0]),
    responseShape: shapeOf({ requestId: 'x', tokens: list }),
  }
}

function officialRequestHeaders() {
  const headers = {
    'Content-Type': 'application/json',
    'x-request-source': 'uniswap-interface',
    'x-app-version': process.env.REACT_APP_VERSION || '1.0.0',
    Origin: OFFICIAL_ORIGIN,
    Referer: `${OFFICIAL_ORIGIN}/`,
    'User-Agent': 'my-uniswap-interface-compare-swappable/1',
  }
  if (OFFICIAL_KEY) {
    headers['x-api-key'] = OFFICIAL_KEY
  }
  return headers
}

async function fetchSwappable(baseUrl, label) {
  const url = `${baseUrl}/v1/swappable_tokens`
  const headers = label === 'official' ? officialRequestHeaders() : {}
  const res = await axios.get(url, { params: DEFAULT_QUERY, headers, timeout: 60_000 })
  return res.data
}

function formatOfficialFetchError(e) {
  const status = e.response?.status
  const body = e.response?.data
  const code =
    body && typeof body === 'object' ? body.errorCode || body.message || JSON.stringify(body) : ''
  let msg = e.message
  if (status) msg = `HTTP ${status}${code ? ` (${code})` : ''}`
  if (status === 409 || status === 403) {
    msg +=
      ' — gateway rejected the request. Set UNISWAP_API_KEY in backend/.env (sent as x-api-key only) and retry.'
  }
  return msg
}

function printSummary(label, data) {
  const s = summarizeTokens(data?.tokens)
  console.log(`\n=== ${label} ===`)
  console.log(`  tokens.count:              ${s.count}`)
  console.log(`  unique chainIds:           ${s.uniqueChains}  [${s.chainIds.join(', ')}]`)
  console.log(`  native (0x0000) entries:   ${s.nativeCount}`)
  console.log(`  bridgeInfo canonical:      ${s.bridgedCanonicalCount}`)
  console.log(`  mainnet ERC20 (chain 1):   ${s.mainnetErc20Count}`)
  console.log(`  UI "+N" badge (5 cap):     +${s.horizontalOverflowBadge}`)
  console.log(`  response shape:            ${s.responseShape}`)
  console.log(`  token[0] shape:            ${s.tokenShape}`)
  console.log('  first 12:')
  for (const row of s.first12) {
    console.log(`    chain=${row.chainId} ${row.symbol} addr=${row.address} logo=${row.logo}`)
  }
}

async function main() {
  console.log('Query:', DEFAULT_QUERY)
  console.log('Official:', OFFICIAL_BASE)
  console.log('Local:   ', LOCAL_BASE)
  console.log('Official x-api-key:', OFFICIAL_KEY ? '(set)' : '(missing — expect 403/409)')

  let official
  let local
  try {
    official = await fetchSwappable(OFFICIAL_BASE, 'official')
    writeFileSync(TMP_OFFICIAL, JSON.stringify(official, null, 2))
    console.log(`\nWrote ${TMP_OFFICIAL}`)
  } catch (e) {
    console.error('\nOfficial fetch FAILED:', formatOfficialFetchError(e))
    if (existsSync(TMP_OFFICIAL)) {
      official = JSON.parse(readFileSync(TMP_OFFICIAL, 'utf8'))
      console.log('Using cached official fixture:', TMP_OFFICIAL)
    }
  }

  try {
    local = await fetchSwappable(LOCAL_BASE, 'local')
    writeFileSync(TMP_LOCAL, JSON.stringify(local, null, 2))
    console.log(`Wrote ${TMP_LOCAL}`)
  } catch (e) {
    console.error('\nLocal fetch FAILED:', e.message)
    console.error('Start backend on port 4000 and retry.')
    process.exitCode = 1
    return
  }

  if (official) printSummary('OFFICIAL', official)
  printSummary('LOCAL', local)

  if (official?.tokens && local?.tokens) {
    const o = summarizeTokens(official.tokens)
    const l = summarizeTokens(local.tokens)
    console.log('\n=== DIFF (high level) ===')
    if (o.count !== l.count) {
      console.log(`  count: official ${o.count} vs local ${l.count}`)
    }
    if (o.mainnetErc20Count !== l.mainnetErc20Count) {
      console.log(
        `  mainnet ERC20: official ${o.mainnetErc20Count} vs local ${l.mainnetErc20Count} (expect 0)`,
      )
    }
    if (o.horizontalOverflowBadge !== l.horizontalOverflowBadge) {
      console.log(
        `  "+N" badge: official +${o.horizontalOverflowBadge} vs local +${l.horizontalOverflowBadge}`,
      )
    }
    if (o.responseShape !== l.responseShape) {
      console.log(
        `  shape mismatch:\n    official ${o.responseShape}\n    local    ${l.responseShape}`,
      )
    }
    const oChains = new Set(o.chainIds)
    const lChains = new Set(l.chainIds)
    const onlyOfficial = o.chainIds.filter((id) => !lChains.has(id))
    const onlyLocal = l.chainIds.filter((id) => !oChains.has(id))
    if (onlyOfficial.length || onlyLocal.length) {
      console.log(`  chainIds only on official: [${onlyOfficial.join(', ')}]`)
      console.log(`  chainIds only on local:    [${onlyLocal.join(', ')}]`)
    }
    const pairKey = (t) => `${t.chainId}:${(t.address || '').toLowerCase()}`
    const oMap = new Map(official.tokens.map((t) => [pairKey(t), t]))
    const lMap = new Map(local.tokens.map((t) => [pairKey(t), t]))
    const keys = new Set([...oMap.keys(), ...lMap.keys()])
    const mismatches = []
    for (const k of keys) {
      const a = oMap.get(k)
      const b = lMap.get(k)
      if (!a || !b) {
        mismatches.push(`${k}: ${a ? 'official only' : 'local only'}`)
        continue
      }
      if (a.symbol !== b.symbol || a.name !== b.name) {
        mismatches.push(`${k}: symbol/name ${a.symbol}/${a.name} vs ${b.symbol}/${b.name}`)
      }
    }
    if (mismatches.length) {
      console.log('  token pair mismatches:')
      for (const m of mismatches.slice(0, 20)) console.log(`    ${m}`)
    } else if (!onlyOfficial.length && !onlyLocal.length && o.count === l.count) {
      console.log('  chainId+address pairs: MATCH')
    }
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
