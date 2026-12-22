/**
 * Split Polygon's native "mapped" API JSON into:
 * - mapped.polygon-api.json — full Polygon shape (originTokenAddress, wrappedTokens, …)
 *   consumed by `yarn build:polygon-mappings`
 * - mapped.tokenlist.json — Uniswap Token List schema (IDE-friendly, chainId 137 + address)
 *
 * Run from package root: yarn normalize:polygon-tokenlist
 *
 * Source file (Polygon API shape: numeric top-level `version`, `tokens[]` with wrappedTokens):
 * 1. --input <path> / -i <path>  (highest priority)
 * 2. env POLYGON_RAW_LIST_PATH
 * 3. mapped.polygon-api.json (if present and valid)
 * 4. mapped.tokenlist.json (only if still Polygon API format)
 *
 * Examples (after downloading a new list from Polygon):
 *
 *   yarn normalize:polygon-tokenlist --input C:\path\to\mapped.tokenlist.json
 *
 *   # PowerShell
 *   $env:POLYGON_RAW_LIST_PATH = "C:\path\to\mapped.tokenlist.json"
 *   yarn normalize:polygon-tokenlist
 *
 *   # cmd.exe
 *   set POLYGON_RAW_LIST_PATH=C:\path\to\mapped.tokenlist.json
 *   yarn normalize:polygon-tokenlist
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, dirname, isAbsolute } from 'path'
import { fileURLToPath } from 'url'
import { utils } from 'ethers'
import type {
  PolygonTokenListResponse,
  PolygonWrappedToken,
} from './constants/types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const INPUT_DIR = resolve(
  __dirname,
  '../INPUT_URL/api-polygon-tokens.polygon.technology/tokenlists'
)
const UNISWAP_LIST_PATH = resolve(INPUT_DIR, 'mapped.tokenlist.json')
const POLYGON_API_PATH = resolve(INPUT_DIR, 'mapped.polygon-api.json')

const POS_BRIDGE_TAG = 'pos'
const POLYGON_POS_CHAIN_ID = 137
/** @see @uniswap/token-lists TokenInfo.symbol maxLength */
const SYMBOL_MAX_LEN = 20
/** @see @uniswap/token-lists TokenInfo.name maxLength */
const NAME_MAX_LEN = 60

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/

function stripUnsafeControlChars(raw: string): string {
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    const isTabOrNewline = code === 0x09 || code === 0x0a || code === 0x0d
    const isControl = (code >= 0x00 && code <= 0x1f) || code === 0x7f
    if (!isControl || isTabOrNewline) {
      out += raw[i]
    }
  }
  return out
}

function sanitizeTokenName(raw: string): { name: string; truncated: boolean } {
  let s = stripUnsafeControlChars(String(raw ?? ''))
    .replace(/[\n\r\t]+/g, ' ')
    .trim()
  const truncated = s.length > NAME_MAX_LEN
  if (truncated) {
    s = s.slice(0, NAME_MAX_LEN)
  }
  return { name: s, truncated }
}

/** Uniswap schema: symbol matches ^\S+$ and maxLength 20 (no whitespace). */
function sanitizeTokenSymbol(
  raw: string,
  addressChecksummed: string
): {
  symbol: string
  strippedWhitespace: boolean
  truncatedLength: boolean
  usedFallback: boolean
} {
  const original = String(raw ?? '')
  const strippedWhitespace = /\s/.test(original)
  let s = original.replace(/\s+/g, '')
  const truncatedLength = s.length > SYMBOL_MAX_LEN
  if (truncatedLength) {
    s = s.slice(0, SYMBOL_MAX_LEN)
  }
  let usedFallback = false
  if (s.length === 0) {
    s = `t${addressChecksummed.slice(2, 10).toLowerCase()}`
    usedFallback = true
  }
  return { symbol: s, strippedWhitespace, truncatedLength, usedFallback }
}

function isPolygonApiShape(data: unknown): data is PolygonTokenListResponse {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  return typeof d.version === 'number' && Array.isArray(d.tokens)
}

function isUniswapTokenListShape(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  const v = d.version
  if (!v || typeof v !== 'object') return false
  const vo = v as Record<string, unknown>
  return (
    typeof vo.major === 'number' &&
    typeof vo.minor === 'number' &&
    typeof vo.patch === 'number'
  )
}

function parseCliInputPath(): string | undefined {
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') {
      console.log(`normalize:polygon-tokenlist

Read Polygon native mapped JSON, write:
  ${POLYGON_API_PATH}
  ${UNISWAP_LIST_PATH}

Usage:
  yarn normalize:polygon-tokenlist [--input|-i <path>]

Environment:
  POLYGON_RAW_LIST_PATH   Path to downloaded Polygon mapped list (Polygon API shape)

Examples:
  yarn normalize:polygon-tokenlist -i ./downloads/mapped.tokenlist.json
  $env:POLYGON_RAW_LIST_PATH = "D:\\path\\to\\mapped.tokenlist.json"; yarn normalize:polygon-tokenlist`)
      process.exit(0)
    }
    if (a === '--input' || a === '-i') {
      const next = argv[i + 1]
      if (!next || next.startsWith('-')) {
        console.error('normalize:polygon-tokenlist: missing path after', a)
        process.exit(1)
      }
      return next
    }
  }
  return undefined
}

function resolveInputPath(p: string): string {
  return isAbsolute(p) ? p : resolve(process.cwd(), p)
}

function loadPolygonRaw(cliPath: string | undefined): {
  data: PolygonTokenListResponse
  sourceLabel: string
} {
  const envPath = process.env.POLYGON_RAW_LIST_PATH
    ? resolveInputPath(process.env.POLYGON_RAW_LIST_PATH)
    : undefined
  const cliResolved = cliPath ? resolveInputPath(cliPath) : undefined

  if (cliResolved) {
    if (!existsSync(cliResolved)) {
      throw new Error(`--input file not found: ${cliResolved}`)
    }
    const parsed = JSON.parse(readFileSync(cliResolved, 'utf-8')) as unknown
    if (!isPolygonApiShape(parsed)) {
      throw new Error(
        `--input file is not Polygon API format (expect numeric top-level "version"): ${cliResolved}`
      )
    }
    return {
      data: parsed,
      sourceLabel: `CLI --input (${cliResolved})`,
    }
  }

  const tryOrder: { path: string; label: string }[] = []
  if (envPath) {
    tryOrder.push({ path: envPath, label: `POLYGON_RAW_LIST_PATH (${envPath})` })
  }
  tryOrder.push(
    { path: POLYGON_API_PATH, label: `default (${POLYGON_API_PATH})` },
    { path: UNISWAP_LIST_PATH, label: `fallback (${UNISWAP_LIST_PATH})` }
  )

  const triedPaths = tryOrder.map((t) => t.path)
  for (const { path: p, label } of tryOrder) {
    if (!existsSync(p)) continue
    const parsed = JSON.parse(readFileSync(p, 'utf-8')) as unknown
    if (isPolygonApiShape(parsed)) {
      return { data: parsed, sourceLabel: label }
    }
  }
  throw new Error(
    `No Polygon API-format list found. Expected numeric top-level "version" and "tokens[]". Tried:\n${triedPaths.join('\n')}\nUse: yarn normalize:polygon-tokenlist --input <path> or set POLYGON_RAW_LIST_PATH.`
  )
}

function pickPosWrapped(
  wrappedTokens: PolygonWrappedToken[] | undefined
): PolygonWrappedToken | undefined {
  return wrappedTokens?.find((w) => w.tags?.includes(POS_BRIDGE_TAG))
}

function buildUniswapTokens(data: PolygonTokenListResponse): {
  tokens: Array<{
    chainId: number
    address: string
    name: string
    symbol: string
    decimals: number
    logoURI?: string
  }>
  truncatedSymbols: number
  truncatedNames: number
  adjustedSymbols: number
  skippedInvalidAddress: number
  skippedZeroAddress: number
} {
  const byAddress = new Map<
    string,
    {
      chainId: number
      address: string
      name: string
      symbol: string
      decimals: number
      logoURI?: string
    }
  >()
  let truncatedSymbols = 0
  let truncatedNames = 0
  let adjustedSymbols = 0
  let skippedInvalidAddress = 0
  let skippedZeroAddress = 0

  for (const token of data.tokens) {
    const pos = pickPosWrapped(token.wrappedTokens)
    const rawAddr = pos?.wrappedTokenAddress
    if (!rawAddr || !ADDR_RE.test(rawAddr)) {
      skippedInvalidAddress++
      continue
    }
    const lower = rawAddr.toLowerCase()
    if (lower === '0x0000000000000000000000000000000000000000') {
      skippedZeroAddress++
      continue
    }
    let checksummed: string
    try {
      checksummed = utils.getAddress(rawAddr)
    } catch {
      skippedInvalidAddress++
      continue
    }
    const key = checksummed.toLowerCase()
    if (byAddress.has(key)) continue

    const { name, truncated: nameTruncated } = sanitizeTokenName(
      String(token.name ?? '')
    )
    if (nameTruncated) truncatedNames++

    const sym = sanitizeTokenSymbol(String(token.symbol ?? ''), checksummed)
    const symbol = sym.symbol
    if (sym.strippedWhitespace || sym.truncatedLength || sym.usedFallback) {
      adjustedSymbols++
    }
    if (sym.truncatedLength) truncatedSymbols++

    const dec = Number(token.decimals)
    const decimals = Number.isFinite(dec) ? Math.trunc(dec) : 18

    const entry: {
      chainId: number
      address: string
      name: string
      symbol: string
      decimals: number
      logoURI?: string
    } = {
      chainId: POLYGON_POS_CHAIN_ID,
      address: checksummed,
      name,
      symbol,
      decimals,
    }
    if (typeof token.logoURI === 'string' && token.logoURI.length > 0) {
      entry.logoURI = token.logoURI
    }
    byAddress.set(key, entry)
  }

  const tokens = Array.from(byAddress.values()).sort((a, b) =>
    a.address.toLowerCase().localeCompare(b.address.toLowerCase())
  )
  return {
    tokens,
    truncatedSymbols,
    truncatedNames,
    adjustedSymbols,
    skippedInvalidAddress,
    skippedZeroAddress,
  }
}

function main(): void {
  const cliPath = parseCliInputPath()
  const { data: raw, sourceLabel } = loadPolygonRaw(cliPath)
  writeFileSync(POLYGON_API_PATH, JSON.stringify(raw, null, 2), 'utf-8')

  const {
    tokens,
    truncatedSymbols,
    truncatedNames,
    adjustedSymbols,
    skippedInvalidAddress,
    skippedZeroAddress,
  } = buildUniswapTokens(raw)

  const patch =
    typeof raw.version === 'number' && Number.isFinite(raw.version)
      ? Math.max(0, Math.trunc(raw.version))
      : 0

  const out = {
    name: raw.name ?? 'Mapped Tokens',
    timestamp: raw.timestamp ?? new Date().toISOString(),
    version: { major: 1, minor: 0, patch },
    tokens,
  }

  if (typeof raw.logoURI === 'string' && raw.logoURI.length > 0) {
    Object.assign(out, { logoURI: raw.logoURI })
  }

  writeFileSync(UNISWAP_LIST_PATH, JSON.stringify(out, null, 2), 'utf-8')

  console.log('normalize:polygon-tokenlist')
  console.log('  source:', sourceLabel)
  console.log('  polygon API ->', POLYGON_API_PATH)
  console.log('  Uniswap list ->', UNISWAP_LIST_PATH)
  console.log('  tokens (Polygon PoS / pos bridge):', tokens.length)
  if (truncatedNames)
    console.log('  names truncated to', NAME_MAX_LEN, ':', truncatedNames)
  if (adjustedSymbols)
    console.log('  symbols sanitized (whitespace/length/fallback):', adjustedSymbols)
  if (truncatedSymbols)
    console.log('  symbols length-truncated (after strip spaces):', truncatedSymbols)
  if (skippedInvalidAddress)
    console.log('  skipped (invalid pos address):', skippedInvalidAddress)
  if (skippedZeroAddress)
    console.log('  skipped (zero address):', skippedZeroAddress)

  const current = JSON.parse(readFileSync(UNISWAP_LIST_PATH, 'utf-8')) as unknown
  if (isUniswapTokenListShape(current)) {
    console.log('  OK: mapped.tokenlist.json matches Uniswap-style version object.')
  }
}

main()
