/**
 * Shared helpers: load tokenInfoFromRpc.json and detect placeholder metadata
 * so localTokens / add-token flows can align with on-chain (or cached RPC) truth.
 */

import fs from 'fs'
import path from 'path'
import type { TokenList } from '@laotl5342/token-lists'
import { normalizeTokenLogoUrl } from 'utilities/src/tokens/tokenLogoUrl.js'
import { getBackendWebDir, getBackendRootDir, resolveFirstExistingPath } from '../utils/runtimePaths.js'
import { resolveLogoUrlFromJson } from '../utils/tokenLogoResolver.js'
import { classifyTokenInfoFieldReject } from './tokenInfoConsolidateValidation.js'
import { WEB_MIRROR_TOKEN_LIST_SEGMENTS } from './mergeWebMirrorTokenLists.js'

export type TokenInfoRpcEntry = { decimals: number; symbol: string; name: string; logoUrl?: string }

export function tokenInfoRpcKey(chainId: number, address: string): string {
  return `${chainId}_${(address || '').toLowerCase()}`
}

export function isPlaceholderSymbol(s: string | null | undefined): boolean {
  const t = (s ?? '').trim().toUpperCase()
  if (t === '' || t === '???') {
    return true
  }
  if (/^T[0-9A-F]{6}$/.test(t)) {
    return true
  }
  return false
}

export function isPlaceholderName(n: string | null | undefined): boolean {
  const t = (n ?? '').trim()
  if (!t) {return true}
  if (/^unknown token$/i.test(t)) {return true}
  if (/^token\s+0x/i.test(t)) {return true}
  return false
}

export function isTrustworthyRpcSymbol(symbol: string | null | undefined): boolean {
  return !isPlaceholderSymbol(symbol)
}

export function isTrustworthyRpcName(name: string | null | undefined): boolean {
  return !isPlaceholderName(name)
}

export function isLowQualityTokenInfoRpcEntry(entry: TokenInfoRpcEntry | undefined): boolean {
  if (!entry) {
    return true
  }
  const name = (entry.name ?? '').trim()
  const symUpper = (entry.symbol ?? '').trim().toUpperCase()
  if (isPlaceholderName(name)) {
    return true
  }
  if (isPlaceholderSymbol(entry.symbol)) {
    return true
  }
  if (symUpper === 'UNKNOWN' && /^unknown$/i.test(name)) {
    return true
  }
  if ((symUpper === 'TOKEN' || symUpper === 'UNKNOWN') && !name) {
    return true
  }
  return false
}

export function parseTokenInfoRpcKey(key: string): { chainId: number; address: string } | null {
  const idx = key.indexOf('_')
  if (idx <= 0) {
    return null
  }
  const chainId = Number.parseInt(key.slice(0, idx), 10)
  const address = key.slice(idx + 1).trim().toLowerCase()
  if (!Number.isFinite(chainId) || !/^0x[a-f0-9]{40}$/i.test(address)) {
    return null
  }
  return { chainId, address }
}

/** Normalize and drop entries that still use placeholder symbol/name. */
export function repairTokenInfoRpcEntry(
  raw: { decimals?: number; symbol?: string; name?: string; logoUrl?: string },
  fallback?: TokenInfoRpcEntry,
): TokenInfoRpcEntry | null {
  const repaired = normalizeRpcTokenInfo(raw, fallback)
  if (!repaired || isLowQualityTokenInfoRpcEntry(repaired)) {
    return null
  }
  return repaired
}

export type PruneTokenInfoRpcMapResult = {
  map: Record<string, TokenInfoRpcEntry>
  repaired: number
  resolvedOfficial: number
  removed: number
}

/**
 * Repair in-place metadata (symbol→name, list fallbacks) and remove unresolvable placeholders.
 */
export function pruneAndRepairTokenInfoRpcMap(
  map: Record<string, TokenInfoRpcEntry>,
  options?: {
    resolveOfficial?: (chainId: number, address: string) => TokenInfoRpcEntry | undefined
  },
): PruneTokenInfoRpcMapResult {
  const out: Record<string, TokenInfoRpcEntry> = {}
  let repaired = 0
  let resolvedOfficial = 0
  let removed = 0

  for (const [key, entry] of Object.entries(map)) {
    const repairedEntry = repairTokenInfoRpcEntry(entry)
    if (repairedEntry) {
      const merged: TokenInfoRpcEntry = {
        ...repairedEntry,
        ...(entry.logoUrl && !repairedEntry.logoUrl ? { logoUrl: entry.logoUrl } : {}),
      }
      if (
        merged.symbol !== entry.symbol ||
        merged.name !== entry.name ||
        merged.decimals !== entry.decimals ||
        merged.logoUrl !== entry.logoUrl
      ) {
        repaired += 1
      }
      out[key] = merged
      continue
    }

    const parsed = parseTokenInfoRpcKey(key)
    const official =
      parsed && options?.resolveOfficial
        ? options.resolveOfficial(parsed.chainId, parsed.address)
        : undefined
    if (official && !isLowQualityTokenInfoRpcEntry(official)) {
      out[key] = official
      resolvedOfficial += 1
      continue
    }

    removed += 1
  }

  return { map: out, repaired, resolvedOfficial, removed }
}

export function normalizeRpcTokenInfo(
  raw: { decimals?: number; symbol?: string; name?: string; logoUrl?: string },
  fallback?: TokenInfoRpcEntry,
): TokenInfoRpcEntry | null {
  const decimals =
    typeof raw.decimals === 'number' && Number.isFinite(raw.decimals)
      ? raw.decimals
      : fallback?.decimals ?? 18

  let symbol = (raw.symbol ?? '').toString().trim()
  if (!isTrustworthyRpcSymbol(symbol)) {
    symbol = fallback && isTrustworthyRpcSymbol(fallback.symbol) ? fallback.symbol : symbol
  }

  let name = (raw.name ?? '').toString().trim()
  if (!isTrustworthyRpcName(name)) {
    name = fallback && isTrustworthyRpcName(fallback.name) ? fallback.name : name
  }
  if (!isTrustworthyRpcName(name) && isTrustworthyRpcSymbol(symbol)) {
    name = symbol
  }

  if (!isTrustworthyRpcSymbol(symbol) && !isTrustworthyRpcName(name)) {
    return null
  }

  const logoUrl = normalizeTokenLogoUrl(raw.logoUrl) ?? normalizeTokenLogoUrl(fallback?.logoUrl)
  return {
    decimals,
    symbol: symbol || fallback?.symbol || 'UNKNOWN',
    name: name || fallback?.name || symbol || 'Unknown Token',
    ...(logoUrl ? { logoUrl } : {}),
  }
}

function ingestProductionLogo(
  byKey: Map<string, string>,
  byAddress: Map<string, string>,
  chainId: number,
  address: string,
  logoUrl: string | undefined,
): void {
  const normalized = normalizeTokenLogoUrl(logoUrl)
  if (!normalized) {
    return
  }
  const addr = address.trim().toLowerCase()
  const key = tokenInfoRpcKey(chainId, addr)
  if (!byKey.has(key)) {
    byKey.set(key, normalized)
  }
  if (!byAddress.has(addr)) {
    byAddress.set(addr, normalized)
  }
}

function getDefaultTokenListPath(): string | null {
  const candidates = [
    path.join(getBackendRootDir(), '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), 'node_modules', '@laotl5342', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  return resolveFirstExistingPath(candidates)
}

function ingestTokenListLogos(
  byKey: Map<string, string>,
  byAddress: Map<string, string>,
  listPath: string,
): void {
  if (!fs.existsSync(listPath)) {
    return
  }
  try {
    const list = JSON.parse(fs.readFileSync(listPath, 'utf-8')) as TokenList
    for (const t of list.tokens ?? []) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : Number.parseInt(String(t.chainId ?? ''), 10)
      const address = (t.address ?? '').trim().toLowerCase()
      if (!Number.isFinite(chainId) || !/^0x[a-f0-9]{40}$/i.test(address)) {
        continue
      }
      ingestProductionLogo(byKey, byAddress, chainId, address, t.logoURI)
    }
  } catch {
    // ignore corrupt list
  }
}

let cachedProductionLogoByKey: Map<string, string> | null = null
let cachedProductionLogoByAddress: Map<string, string> | null = null

/** Upstream logo URLs from token lists + localTokens + chain_logo_uris / coingecko_uris JSON. */
export function loadProductionLogoMaps(): { byKey: Map<string, string>; byAddress: Map<string, string> } {
  if (cachedProductionLogoByKey && cachedProductionLogoByAddress) {
    return { byKey: cachedProductionLogoByKey, byAddress: cachedProductionLogoByAddress }
  }

  const byKey = new Map<string, string>()
  const byAddress = new Map<string, string>()
  const webDir = getBackendWebDir()

  const listPaths = [
    path.join(webDir, 'tokenlist.json'),
    path.join(webDir, 'uniswap-default-chainified.tokenlist.json'),
    ...WEB_MIRROR_TOKEN_LIST_SEGMENTS.map((segments) => path.join(webDir, ...segments)),
    getDefaultTokenListPath(),
  ].filter((p): p is string => typeof p === 'string')

  for (const listPath of listPaths) {
    ingestTokenListLogos(byKey, byAddress, listPath)
  }

  const localTokensPath = path.join(webDir, 'localTokens.json')
  if (fs.existsSync(localTokensPath)) {
    try {
      const raw = fs.readFileSync(localTokensPath, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      const tokens = Array.isArray(parsed)
        ? (parsed as Array<Record<string, unknown>>)
        : (((parsed as { tokens?: unknown }).tokens ?? []) as Array<Record<string, unknown>>)
      for (const t of tokens) {
        const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
        const address = typeof t.address === 'string' ? t.address.trim().toLowerCase() : ''
        if (chainId == null || !/^0x[a-f0-9]{40}$/i.test(address)) {
          continue
        }
        const project = t.project as { logoUrl?: string; logoURI?: string; logo?: { url?: string } } | undefined
        const logoUrl =
          (typeof t.logoURI === 'string' ? t.logoURI : undefined) ??
          project?.logoUrl ??
          project?.logoURI ??
          project?.logo?.url
        ingestProductionLogo(byKey, byAddress, chainId, address, logoUrl)
      }
    } catch {
      // ignore corrupt file
    }
  }

  cachedProductionLogoByKey = byKey
  cachedProductionLogoByAddress = byAddress
  return { byKey, byAddress }
}

/** @internal test-only */
export function clearProductionLogoCacheForTesting(): void {
  cachedProductionLogoByKey = null
  cachedProductionLogoByAddress = null
}

/**
 * Resolve upstream production logo URL (token lists → localTokens → cross-chain address → logo_uris JSON).
 */
export function resolveProductionLogoUrl(chainId: number, address: string): string | undefined {
  const addr = (address ?? '').trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/i.test(addr)) {
    return undefined
  }

  const fromJson = normalizeTokenLogoUrl(resolveLogoUrlFromJson(chainId, addr) ?? undefined)
  if (fromJson) {
    return fromJson
  }

  const { byKey, byAddress } = loadProductionLogoMaps()
  return byKey.get(tokenInfoRpcKey(chainId, addr)) ?? byAddress.get(addr)
}

let cachedMap: Record<string, TokenInfoRpcEntry> | null = null
let cachedMtimeMs = 0

/**
 * Load tokenInfoFromRpc.json (lazy, re-read if file mtime changed).
 */
export function loadTokenInfoFromRpcMap(): Record<string, TokenInfoRpcEntry> {
  const filePath = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')
  if (!fs.existsSync(filePath)) {
    cachedMap = {}
    cachedMtimeMs = 0
    return {}
  }
  try {
    const st = fs.statSync(filePath)
    if (cachedMap && st.mtimeMs === cachedMtimeMs) {
      return cachedMap
    }
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Record<string, TokenInfoRpcEntry>
    cachedMap = parsed && typeof parsed === 'object' ? parsed : {}
    cachedMtimeMs = st.mtimeMs
    return cachedMap
  } catch {
    cachedMap = {}
    cachedMtimeMs = 0
    return {}
  }
}

export function getTokenInfoFromRpcFile(chainId: number, address: string): TokenInfoRpcEntry | undefined {
  const key = tokenInfoRpcKey(chainId, address)
  const map = loadTokenInfoFromRpcMap()
  return map[key]
}

function getTokenListPath(): string | null {
  const webDir = getBackendWebDir()
  const candidates = [
    path.join(webDir, 'tokenlist.json'),
    path.join(webDir, 'uniswap-default-chainified.tokenlist.json'),
    path.join(process.cwd(), 'src', 'web', 'tokenlist.json'),
  ]
  return resolveFirstExistingPath(candidates)
}

let cachedListMap: Map<string, TokenInfoRpcEntry> | null = null
let cachedByAddressMap: Map<string, TokenInfoRpcEntry> | null = null
let cachedLocalGoodByAddressMap: Map<string, TokenInfoRpcEntry> | null = null

/** Prefer canonical mainnet metadata when the same bridged address appears on multiple chains. */
const TOKEN_LIST_CHAIN_PREFERENCE = [1, 8453, 42161, 10, 137, 56, 43114, 42220, 81457, 480, 1868, 7777777]

function chainPreferenceRank(chainId: number): number {
  const idx = TOKEN_LIST_CHAIN_PREFERENCE.indexOf(chainId)
  return idx === -1 ? TOKEN_LIST_CHAIN_PREFERENCE.length + chainId : idx
}

function pickPreferredTokenListEntry(
  candidates: Array<{ chainId: number; entry: TokenInfoRpcEntry }>,
): TokenInfoRpcEntry | undefined {
  if (candidates.length === 0) {
    return undefined
  }
  candidates.sort((a, b) => chainPreferenceRank(a.chainId) - chainPreferenceRank(b.chainId))
  return candidates[0]?.entry
}

/** Official chainified token list metadata (chainId_address → symbol/name/decimals). */
export function loadTokenListMetadataMap(): Map<string, TokenInfoRpcEntry> {
  if (cachedListMap) {
    return cachedListMap
  }
  const listPath = getTokenListPath()
  const map = new Map<string, TokenInfoRpcEntry>()
  if (!listPath || !fs.existsSync(listPath)) {
    cachedListMap = map
    return map
  }
  try {
    const list = JSON.parse(fs.readFileSync(listPath, 'utf-8')) as TokenList
    for (const t of list.tokens ?? []) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : Number.parseInt(String(t.chainId ?? ''), 10)
      const address = (t.address ?? '').trim().toLowerCase()
      if (!Number.isFinite(chainId) || !/^0x[a-f0-9]{40}$/i.test(address)) {
        continue
      }
      const symbol = (t.symbol ?? '').toString().trim()
      const name = (t.name ?? '').toString().trim()
      if (!isTrustworthyRpcSymbol(symbol) && !isTrustworthyRpcName(name)) {
        continue
      }
      map.set(tokenInfoRpcKey(chainId, address), {
        decimals: typeof t.decimals === 'number' ? t.decimals : 18,
        symbol: symbol || 'UNKNOWN',
        name: name || symbol || 'Unknown Token',
      })
    }
  } catch {
    // ignore corrupt list
  }
  cachedListMap = map
  return map
}

export function getTokenInfoFromTokenList(chainId: number, address: string): TokenInfoRpcEntry | undefined {
  return loadTokenListMetadataMap().get(tokenInfoRpcKey(chainId, address))
}

/**
 * Bridged tokens often share the same address across L2s; official lists carry metadata per deployment chain.
 * Use when chainId+address on local row does not match list/RPC (e.g. L2 address stored under mainnet chainId).
 */
export function loadTokenListMetadataByAddressMap(): Map<string, TokenInfoRpcEntry> {
  if (cachedByAddressMap) {
    return cachedByAddressMap
  }
  const listPath = getTokenListPath()
  const grouped = new Map<string, Array<{ chainId: number; entry: TokenInfoRpcEntry }>>()
  if (listPath && fs.existsSync(listPath)) {
    try {
      const list = JSON.parse(fs.readFileSync(listPath, 'utf-8')) as TokenList
      for (const t of list.tokens ?? []) {
        const chainId = typeof t.chainId === 'number' ? t.chainId : Number.parseInt(String(t.chainId ?? ''), 10)
        const address = (t.address ?? '').trim().toLowerCase()
        if (!Number.isFinite(chainId) || !/^0x[a-f0-9]{40}$/i.test(address)) {
          continue
        }
        const symbol = (t.symbol ?? '').toString().trim()
        const name = (t.name ?? '').toString().trim()
        if (!isTrustworthyRpcSymbol(symbol) && !isTrustworthyRpcName(name)) {
          continue
        }
        const entry: TokenInfoRpcEntry = {
          decimals: typeof t.decimals === 'number' ? t.decimals : 18,
          symbol: symbol || 'UNKNOWN',
          name: name || symbol || 'Unknown Token',
        }
        const bucket = grouped.get(address) ?? []
        bucket.push({ chainId, entry })
        grouped.set(address, bucket)
      }
    } catch {
      // ignore corrupt list
    }
  }
  const map = new Map<string, TokenInfoRpcEntry>()
  for (const [address, candidates] of grouped) {
    const picked = pickPreferredTokenListEntry(candidates)
    if (picked) {
      map.set(address, picked)
    }
  }
  cachedByAddressMap = map
  return map
}

export function getTokenInfoFromTokenListByAddress(address: string): TokenInfoRpcEntry | undefined {
  const addr = (address ?? '').trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/i.test(addr)) {
    return undefined
  }
  return loadTokenListMetadataByAddressMap().get(addr)
}

/** Good-quality metadata from localTokens.json keyed by address (any chain). */
export function loadLocalTokensGoodMetadataByAddressMap(): Map<string, TokenInfoRpcEntry> {
  if (cachedLocalGoodByAddressMap) {
    return cachedLocalGoodByAddressMap
  }
  const map = new Map<string, TokenInfoRpcEntry>()
  const filePath = path.join(getBackendWebDir(), 'localTokens.json')
  if (!fs.existsSync(filePath)) {
    cachedLocalGoodByAddressMap = map
    return map
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    const tokens = Array.isArray(parsed)
      ? (parsed as Array<Record<string, unknown>>)
      : (((parsed as { tokens?: unknown }).tokens ?? []) as Array<Record<string, unknown>>)
    const grouped = new Map<string, Array<{ chainId: number; entry: TokenInfoRpcEntry }>>()
    for (const t of tokens) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
      const address = typeof t.address === 'string' ? t.address.trim().toLowerCase() : ''
      if (chainId == null || !/^0x[a-f0-9]{40}$/i.test(address)) {
        continue
      }
      const symbol = String(t.symbol ?? '').trim()
      const name = String(t.name ?? '').trim()
      if (!isTrustworthyRpcSymbol(symbol) && !isTrustworthyRpcName(name)) {
        continue
      }
      const entry: TokenInfoRpcEntry = {
        decimals: typeof t.decimals === 'number' && Number.isFinite(t.decimals) ? t.decimals : 18,
        symbol: symbol || 'UNKNOWN',
        name: name || symbol || 'Unknown Token',
      }
      const bucket = grouped.get(address) ?? []
      bucket.push({ chainId, entry })
      grouped.set(address, bucket)
    }
    for (const [address, candidates] of grouped) {
      const picked = pickPreferredTokenListEntry(candidates)
      if (picked) {
        map.set(address, picked)
      }
    }
  } catch {
    // ignore corrupt file
  }
  cachedLocalGoodByAddressMap = map
  return map
}

export function getTokenInfoFromLocalTokensByAddress(address: string): TokenInfoRpcEntry | undefined {
  const addr = (address ?? '').trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/i.test(addr)) {
    return undefined
  }
  return loadLocalTokensGoodMetadataByAddressMap().get(addr)
}

/**
 * Official metadata that already satisfies consolidate TokenInfo symbol/name rules.
 * Order: same-chain tokenlist → cross-chain tokenlist → RPC cache (only when compliant).
 */
export function resolveCompliantOfficialTokenMetadata(
  chainId: number,
  address: string,
): TokenInfoRpcEntry | undefined {
  const addressLower = (address ?? '').trim().toLowerCase()
  const candidates = [
    getTokenInfoFromTokenList(chainId, addressLower),
    getTokenInfoFromTokenListByAddress(addressLower),
    getTokenInfoFromRpcFile(chainId, addressLower),
  ]
  for (const entry of candidates) {
    if (!entry) {
      continue
    }
    if (classifyTokenInfoFieldReject(entry.name, entry.symbol) === null) {
      return entry
    }
  }
  return undefined
}

/** Resolve metadata: RPC file → same-chain list → cross-chain list by address. */
export function resolveTokenMetadata(
  chainId: number,
  address: string,
): TokenInfoRpcEntry | undefined {
  const addressLower = (address ?? '').trim().toLowerCase()
  const fromRpc = getTokenInfoFromRpcFile(chainId, addressLower)
  if (fromRpc && !isLowQualityTokenInfoRpcEntry(fromRpc)) {
    return fromRpc
  }
  const fromList = getTokenInfoFromTokenList(chainId, addressLower)
  if (fromList && !isLowQualityTokenInfoRpcEntry(fromList)) {
    return fromList
  }
  const fromAddress = getTokenInfoFromTokenListByAddress(addressLower)
  if (fromAddress && !isLowQualityTokenInfoRpcEntry(fromAddress)) {
    return fromAddress
  }
  const fromLocal = getTokenInfoFromLocalTokensByAddress(addressLower)
  if (fromLocal && !isLowQualityTokenInfoRpcEntry(fromLocal)) {
    return fromLocal
  }
  return undefined
}

export type PlaceholderTokenRef = { chainId: number; address: string }

/** localTokens.json 中 symbol/name 仍为占位符的 EVM token（修复 Unknown Token 专用）。 */
export function collectPlaceholderTokensFromLocalTokens(
  localTokensPath?: string,
): PlaceholderTokenRef[] {
  const filePath = localTokensPath ?? path.join(getBackendWebDir(), 'localTokens.json')
  if (!fs.existsSync(filePath)) {
    return []
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    const arr = Array.isArray(parsed)
      ? (parsed as Array<Record<string, unknown>>)
      : (((parsed as { tokens?: unknown }).tokens ?? []) as Array<Record<string, unknown>>)
    if (!Array.isArray(arr)) {
      return []
    }
    const out: PlaceholderTokenRef[] = []
    for (const t of arr) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
      const address = typeof t.address === 'string' ? t.address.trim().toLowerCase() : ''
      if (chainId == null || !/^0x[a-f0-9]{40}$/i.test(address)) {
        continue
      }
      const symbol = typeof t.symbol === 'string' ? t.symbol : String(t.symbol ?? '')
      const name = typeof t.name === 'string' ? t.name : String(t.name ?? '')
      if (isPlaceholderSymbol(symbol) || isPlaceholderName(name)) {
        out.push({ chainId, address })
      }
    }
    return out
  } catch {
    return []
  }
}
