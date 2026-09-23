/**
 * Local chainlist.org snapshot → curated public HTTPS RPC URLs (backend /api/rpc fallbacks).
 * Mirrors apps/web/scripts/chainlistRpcCatalog.mjs filtering rules.
 */

import fs from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from './runtimePaths.js'

export const CHAINLIST_RPCS_JSON_RELATIVE =
  'packages/token-list-bridge-utils/INPUT_URL/chainlist.org/rpcs.json'

export const DEFAULT_MAX_CHAINLIST_RPC_CONFIG_URLS = 6

const TRACKING_RANK: Record<string, number> = {
  none: 0,
  limited: 1,
  unspecified: 2,
  yes: 3,
}

const UNSUITABLE_FORK_URL_RE =
  /(?:^wss:)|(?:flashbots\.net)|(?:mevblocker\.io)|(?:builder0x69\.io)|(?:blocknative\.com\/boost)|(?:blxrbdn\.com)|(?:virtual\.mainnet\.rpc\.tenderly)|(?:graph-node)|(?:thegraph\.com)|(?:[?&]api_key=)|(?:\/ws\/)/i

const OPAQUE_PATH_TOKEN_RE = /\/[a-f0-9-]{32,}(?:\/|$|\?)/i

type ChainlistRpcEntry = {
  url?: string
  tracking?: string
}

type ChainlistChainEntry = {
  chainId?: number
  rpc?: ChainlistRpcEntry[]
}

let cachedCatalog: ChainlistChainEntry[] | null = null
let cachedCatalogPath: string | null = null

export function resolveChainlistRpcsJsonPath(repoRoot: string = getRepoRootDir()): string {
  const fromEnv = process.env.CHAINLIST_RPCS_JSON_PATH?.trim()
  if (fromEnv) {
    return fromEnv
  }
  return path.join(repoRoot, CHAINLIST_RPCS_JSON_RELATIVE)
}

export function isSuitableChainlistPublicRpcUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed.startsWith('https://')) {
    return false
  }
  if (UNSUITABLE_FORK_URL_RE.test(trimmed)) {
    return false
  }
  if (OPAQUE_PATH_TOKEN_RE.test(trimmed)) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (!parsed.hostname) {
      return false
    }
  } catch {
    return false
  }
  return true
}

function trackingRank(entry: ChainlistRpcEntry): number {
  const key = String(entry.tracking ?? '').toLowerCase()
  return TRACKING_RANK[key] ?? 4
}

function readCatalogEntries(filePath: string): ChainlistChainEntry[] {
  if (!fs.existsSync(filePath)) {
    return []
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as ChainlistChainEntry[]) : []
  } catch {
    return []
  }
}

export function loadChainlistCatalog(repoRoot: string = getRepoRootDir()): ChainlistChainEntry[] {
  const filePath = resolveChainlistRpcsJsonPath(repoRoot)
  if (cachedCatalog && cachedCatalogPath === filePath) {
    return cachedCatalog
  }
  cachedCatalog = readCatalogEntries(filePath)
  cachedCatalogPath = filePath
  return cachedCatalog
}

export function getChainlistPublicRpcUrlsForChain(
  chainId: number,
  options?: { repoRoot?: string; maxUrls?: number; exclude?: string[] },
): string[] {
  const repoRoot = options?.repoRoot ?? getRepoRootDir()
  const maxUrls = options?.maxUrls ?? DEFAULT_MAX_CHAINLIST_RPC_CONFIG_URLS
  const exclude = new Set((options?.exclude ?? []).map((u) => u.trim()).filter(Boolean))
  const entries = loadChainlistCatalog(repoRoot)
  const chain = entries.find((entry) => Number(entry.chainId) === chainId)
  if (!chain?.rpc?.length) {
    return []
  }

  const ranked = chain.rpc
    .filter((entry): entry is ChainlistRpcEntry & { url: string } => typeof entry?.url === 'string')
    .filter((entry) => isSuitableChainlistPublicRpcUrl(entry.url))
    .filter((entry) => !exclude.has(entry.url.trim()))
    .sort((a, b) => trackingRank(a) - trackingRank(b))

  const seen = new Set<string>()
  const out: string[] = []
  for (const entry of ranked) {
    const trimmed = entry.url.trim()
    if (!trimmed || seen.has(trimmed)) {
      continue
    }
    seen.add(trimmed)
    out.push(trimmed)
    if (out.length >= maxUrls) {
      break
    }
  }
  return out
}
