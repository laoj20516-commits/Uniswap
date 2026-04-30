/**
 * Merge TokenList-shaped JSON from backend/src/web mirrors into one list (first wins per chainId+address).
 * Paths align with apps/web `LOCAL_WEB_TOKEN_LIST_PATHS` + optional workspace `uniswap-default.tokenlist.json`.
 *
 * Used by `buildUnifiedChainifiedTokenlist.ts` before `chainify`, so GET /api/lists/default 与离线 /web 镜像同源。
 *
 * 解析使用 `parseSafe` 的 `JsonValue` 与 `@laotl5342/token-lists` 的 `TokenInfo` / `TokenList`（与生产 Token List 规范一致）。
 */

import fs from 'fs'
import path from 'path'
import { Ajv, type ValidateFunction } from 'ajv'
import type { TokenInfo, TokenList, Version } from '@laotl5342/token-lists'
import { parseSafe, type JsonValue } from '../types/scalars.js'
import { getPackagesDir, resolveFirstExistingPath } from '../utils/runtimePaths.js'

/** 与 `import tokenlist.schema.json with { type: 'json' }` 等价；避免 Jest/ts-jest CommonJS 下 TS2823，生产与测试同路径 */
const tokenListSchema = JSON.parse(
  fs.readFileSync(path.join(getPackagesDir(), 'token-lists', 'src', 'tokenlist.schema.json'), 'utf8'),
) as Record<string, unknown>

const TOKENLIST_SCHEMA_ID = 'https://uniswap.org/tokenlist.schema.json' as const
const EXTENSION_MAP_SCHEMA_REF = `${TOKENLIST_SCHEMA_ID}#/definitions/ExtensionMap` as const

let validateExtensionMapRaw: ValidateFunction | undefined

function getExtensionMapValidator(): ValidateFunction {
  if (validateExtensionMapRaw === undefined) {
    const ajv = new Ajv({ allErrors: true, strict: false, logger: false })
    ajv.addSchema(tokenListSchema)
    const v = ajv.getSchema(EXTENSION_MAP_SCHEMA_REF)
    if (!v) {
      throw new Error(`mergeWebMirrorTokenLists: missing Ajv schema ${EXTENSION_MAP_SCHEMA_REF}`)
    }
    validateExtensionMapRaw = v
  }
  return validateExtensionMapRaw
}

/** Runtime: tokenlist.schema.json `ExtensionMap`; Ajv + type predicate（无 `as`）。 */
function isTokenListExtensionMap(value: unknown): value is NonNullable<TokenInfo['extensions']> {
  return getExtensionMapValidator()(value) === true
}

/** Relative to backend/src/web — same logical files as apps/web LOCAL_WEB_TOKEN_LIST_PATHS */
export const WEB_MIRROR_TOKEN_LIST_SEGMENTS: readonly string[][] = [
  ['gateway.ipfs.io', 'ipns', 'tokens.uniswap.org', 'default.json'],
  ['tokens.coingecko.com', 'uniswap', 'all.json'],
  ['raw.githubusercontent.com', 'The-Blockchain-Association', 'sec-notice-list', 'master', 'ba-sec-list.json'],
] as const

function getDefaultUniswapPackageListPath(): string | null {
  const candidates = [
    path.join(process.cwd(), 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), 'node_modules', '@laotl5342', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  return resolveFirstExistingPath(candidates)
}

function isJsonRecord(value: JsonValue): value is { [key: string]: JsonValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function tokenKey(chainId: number, address: string): string {
  return `${chainId}:${address}`
}

function normalizeAddress(chainId: number, address: string): string {
  const a = address.trim()
  if (chainId === 101) {return a}
  return a.toLowerCase()
}

function parseChainIdField(value: JsonValue | undefined): number | null {
  if (value === undefined || value === null) {return null}
  if (typeof value === 'number' && Number.isFinite(value)) {return value}
  if (typeof value === 'string') {
    const n = parseInt(value, 10)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function parseDecimalsField(value: JsonValue | undefined): number | null {
  if (value === undefined || value === null) {return null}
  if (typeof value === 'number' && Number.isFinite(value)) {return value}
  if (typeof value === 'string') {
    const n = parseInt(value, 10)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function parseStringField(value: JsonValue | undefined): string {
  if (value === null || value === undefined) {return ''}
  if (typeof value === 'string') {return value}
  if (typeof value === 'number' || typeof value === 'boolean') {return String(value)}
  return ''
}

function parseTagsField(value: JsonValue | undefined): string[] | undefined {
  if (value === undefined || value === null) {return undefined}
  if (!Array.isArray(value)) {return undefined}
  const out: string[] = []
  for (const item of value) {
    if (typeof item === 'string') {out.push(item)}
  }
  return out.length > 0 ? out : undefined
}

/**
 * 若对象上存在 `extensions` 键且值为非 null 对象，则必须为 tokenlist.schema.json 的 `ExtensionMap`；
 * 否则整条 token 视为无效。键不存在或值为 `null` / `undefined` 均视为无 extensions。
 */
function parseExtensionsFieldStrict(row: { [key: string]: JsonValue }):
  | { ok: true; extensions: TokenInfo['extensions'] | undefined }
  | { ok: false } {
  if (!Object.prototype.hasOwnProperty.call(row, 'extensions')) {
    return { ok: true, extensions: undefined }
  }
  const value = row.extensions
  if (value === undefined || value === null) {
    return { ok: true, extensions: undefined }
  }
  if (!isJsonRecord(value)) {
    return { ok: false }
  }
  if (!isTokenListExtensionMap(value)) {
    return { ok: false }
  }
  return { ok: true, extensions: value }
}

/**
 * 将 Token List 文件中单条 token 的 JSON 转为 `@laotl5342/token-lists` 的 `TokenInfo`（与 tokenlist.schema / 前端列表一致）。
 */
export function parseTokenInfoFromJsonValue(row: JsonValue): TokenInfo | null {
  if (!isJsonRecord(row)) {return null}

  const chainId = parseChainIdField(row.chainId)
  if (chainId === null) {return null}

  const addressRaw = row.address
  if (addressRaw === undefined || addressRaw === null) {return null}
  if (typeof addressRaw !== 'string') {return null}

  const address = normalizeAddress(chainId, addressRaw)
  if (!address) {return null}

  const decimals = parseDecimalsField(row.decimals)
  if (decimals === null || decimals < 0 || decimals > 255) {return null}

  const symbol = parseStringField(row.symbol)
  const name = parseStringField(row.name)
  const logoURIRaw = row.logoURI
  const logoURI =
    logoURIRaw !== undefined && logoURIRaw !== null && typeof logoURIRaw === 'string'
      ? logoURIRaw
      : undefined
  const tags = parseTagsField(row.tags)
  const extParsed = parseExtensionsFieldStrict(row)
  if (!extParsed.ok) {
    return null
  }
  const extensions = extParsed.extensions

  const base: TokenInfo = {
    chainId,
    address,
    name: name || symbol || 'Unknown',
    symbol: symbol || '???',
    decimals,
  }
  if (logoURI !== undefined) {
    return { ...base, logoURI, ...(tags ? { tags } : {}), ...(extensions ? { extensions } : {}) }
  }
  if (tags) {
    return { ...base, tags, ...(extensions ? { extensions } : {}) }
  }
  if (extensions) {
    return { ...base, extensions }
  }
  return base
}

/** 读取符合 TokenList 形状的 JSON，返回 `tokens` 数组（元素为 `JsonValue`，逐条再解析为 `TokenInfo`）。 */
function readTokenListTokensFromFile(absPath: string): JsonValue[] | null {
  if (!fs.existsSync(absPath)) {return null}
  try {
    const raw = fs.readFileSync(absPath, 'utf-8')
    const data = parseSafe(raw)
    if (!isJsonRecord(data)) {return null}
    const tokens = data.tokens
    if (!Array.isArray(tokens)) {return null}
    return tokens
  } catch {
    return null
  }
}

export type MergeWebMirrorResult = {
  /** Absolute path to written JSON (TokenList) */
  mergedPath: string
  /** Human-readable lines for logging */
  summaryLines: string[]
  tokenCount: number
}

/**
 * Merge: [optional default package list] → IPFS default.json → CG all.json → SEC list. First wins per (chainId, address).
 * Writes `mergedPath` (default: webDir/_merged.tokenlist.input.json).
 */
export function mergeWebMirrorTokenListsWithDefault(
  webDir: string,
  options?: { outputBasename?: string; includeDefaultPackage?: boolean }
): MergeWebMirrorResult {
  const includeDefault = options?.includeDefaultPackage !== false
  const outName = options?.outputBasename ?? '_merged.tokenlist.input.json'
  const mergedPath = path.join(webDir, outName)

  const map = new Map<string, TokenInfo>()
  const summaryLines: string[] = []

  const sources: { label: string; abs: string }[] = []

  if (includeDefault) {
    const p = getDefaultUniswapPackageListPath()
    if (p) {sources.push({ label: 'uniswap-default.tokenlist (package)', abs: p })}
  }

  for (const segs of WEB_MIRROR_TOKEN_LIST_SEGMENTS) {
    sources.push({ label: segs.join('/'), abs: path.join(webDir, ...segs) })
  }

  let listsLoaded = 0
  for (const { label, abs } of sources) {
    const tokenRows = readTokenListTokensFromFile(abs)
    if (!tokenRows?.length) {
      summaryLines.push(`skip (missing or empty): ${label}`)
      continue
    }
    let added = 0
    for (const row of tokenRows) {
      const t = parseTokenInfoFromJsonValue(row)
      if (!t) {continue}
      const k = tokenKey(t.chainId, t.address)
      if (map.has(k)) {continue}
      map.set(k, t)
      added++
    }
    listsLoaded++
    summaryLines.push(`+ ${label}: +${added} new tokens (${tokenRows.length} in file)`)
  }

  if (map.size === 0) {
    throw new Error(
      'mergeWebMirrorTokenLists: no tokens merged. Sync mirrors (e.g. yarn sync:public-web-to-backend-web) or set SKIP_MERGE_SOURCES=1 and INPUT_PATH/INPUT_URL.',
    )
  }

  const version: Version = { major: 1, minor: 0, patch: 0 }
  const merged: TokenList = {
    name: 'Merged Uniswap + web mirrors (pre-chainify)',
    timestamp: new Date().toISOString(),
    version,
    tokens: Array.from(map.values()),
  }

  if (!fs.existsSync(webDir)) {
    fs.mkdirSync(webDir, { recursive: true })
  }
  fs.writeFileSync(mergedPath, JSON.stringify(merged, null, 2), 'utf-8')
  summaryLines.push(`merged: ${map.size} unique tokens from ${listsLoaded} non-empty list(s)`)
  summaryLines.push(`write: ${mergedPath}`)

  return { mergedPath, summaryLines, tokenCount: map.size }
}
