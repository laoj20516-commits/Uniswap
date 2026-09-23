/**
 * Local chainlist.org snapshot → curated public HTTPS RPC URLs for fork / backend fallback.
 * Source: packages/token-list-bridge-utils/INPUT_URL/chainlist.org/rpcs.json
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getRepoRootDir } from './utils/repoPaths.mjs'

export const CHAINLIST_RPCS_JSON_RELATIVE =
  'packages/token-list-bridge-utils/INPUT_URL/chainlist.org/rpcs.json'

/** Max chainlist-derived URLs appended after hand-curated production fallbacks. */
export const DEFAULT_MAX_CHAINLIST_FORK_URLS = 12

/** Anvil fork modes → chainlist chainId */
export const ANVIL_FORK_CHAIN_IDS = {
  mainnet: 1,
  base: 8453,
}

/**
 * Mainnet hosts in chainlist.org/rpcs.json that typically retain archive state for pinned-block forks.
 * Pruned public endpoints (payload.de, blockrazor, …) are excluded — they pass eth_chainId but fail prepare.
 */
export const CHAINLIST_ARCHIVE_MAINNET_FORK_HOST_PATTERNS = [
  /cloudflare-eth\.com/i,
  /eth\.llamarpc\.com/i,
  /ethereum-rpc\.publicnode\.com/i,
  /1rpc\.io\/eth/i,
  /eth-mainnet\.public\.blastapi\.io/i,
  /eth-mainnet\.g\.alchemy\.com\/v2\/demo/i,
  /api\.securerpc\.com/i,
  /rpc\.eth\.gateway\.fm/i,
  /eth-mainnet-public\.unifra\.io/i,
  /ethereum\.public\.blockpi\.network\/v1\/rpc\/public/i,
  /rpc\.eth\.gateway\.fm/i,
  /eth\.drpc\.org/i,
  /gateway\.tenderly\.co\/public\/mainnet/i,
  /eth\.meowrpc\.com/i,
]

const TRACKING_RANK = {
  none: 0,
  limited: 1,
  unspecified: 2,
  yes: 3,
}

/** Not suitable for Anvil fork or generic backend JSON-RPC. */
const UNSUITABLE_FORK_URL_RE =
  /(?:^wss:)|(?:flashbots\.net)|(?:mevblocker\.io)|(?:builder0x69\.io)|(?:blocknative\.com\/boost)|(?:blxrbdn\.com)|(?:virtual\.mainnet\.rpc\.tenderly)|(?:graph-node)|(?:thegraph\.com)|(?:[?&]api_key=)|(?:\/ws\/)/i

/** Path segments that look like embedded API keys (skip shared/demo endpoints). */
const OPAQUE_PATH_TOKEN_RE = /\/[a-f0-9-]{32,}(?:\/|$|\?)/i

let cachedCatalog = null
let cachedCatalogPath = null

/**
 * @param {string} [repoRoot]
 * @returns {string}
 */
export function resolveChainlistRpcsJsonPath(repoRoot = getRepoRootDir()) {
  const fromEnv = process.env.CHAINLIST_RPCS_JSON_PATH?.trim()
  if (fromEnv) {
    return fromEnv
  }
  return join(repoRoot, CHAINLIST_RPCS_JSON_RELATIVE)
}

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isSuitableChainlistForkUrl(url) {
  const trimmed = String(url || '').trim()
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

/**
 * @param {{ tracking?: string }} entry
 * @returns {number}
 */
function trackingRank(entry) {
  const key = String(entry?.tracking ?? '').toLowerCase()
  return TRACKING_RANK[key] ?? 4
}

/**
 * @param {string} filePath
 * @returns {unknown[]}
 */
function readCatalogEntries(filePath) {
  if (!existsSync(filePath)) {
    return []
  }
  try {
    const raw = readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * @param {string} [repoRoot]
 * @returns {unknown[]}
 */
export function loadChainlistCatalog(repoRoot = getRepoRootDir()) {
  const filePath = resolveChainlistRpcsJsonPath(repoRoot)
  if (cachedCatalog && cachedCatalogPath === filePath) {
    return cachedCatalog
  }
  cachedCatalog = readCatalogEntries(filePath)
  cachedCatalogPath = filePath
  return cachedCatalog
}

/**
 * @param {string[]} urls
 * @returns {string[]}
 */
export function uniqNonEmptyHttpsUrls(urls) {
  const seen = new Set()
  const out = []
  for (const url of urls) {
    const trimmed = String(url || '').trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    out.push(trimmed)
  }
  return out
}

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isLikelyArchiveMainnetForkUrl(url) {
  const trimmed = String(url || '').trim()
  if (!trimmed.startsWith('https://')) {
    return false
  }
  return CHAINLIST_ARCHIVE_MAINNET_FORK_HOST_PATTERNS.some((pattern) => pattern.test(trimmed))
}

/**
 * Archive-capable subset of chainlist mainnet URLs (for Anvil pinned-block fork / prepare).
 *
 * @param {{ repoRoot?: string, maxUrls?: number, exclude?: string[] }} [options]
 * @returns {string[]}
 */
export function getChainlistArchiveMainnetForkUrls(options = {}) {
  const { repoRoot = getRepoRootDir(), maxUrls = DEFAULT_MAX_CHAINLIST_FORK_URLS } = options
  const urls = getChainlistPublicRpcUrls({
    chainId: ANVIL_FORK_CHAIN_IDS.mainnet,
    repoRoot,
    maxUrls: 40,
    exclude: options.exclude,
  })
  return urls.filter(isLikelyArchiveMainnetForkUrl).slice(0, maxUrls)
}

/**
 * @param {{ chainId: number, repoRoot?: string, maxUrls?: number, exclude?: string[] }} options
 * @returns {string[]}
 */
export function getChainlistPublicRpcUrls(options) {
  const { chainId, repoRoot = getRepoRootDir(), maxUrls = DEFAULT_MAX_CHAINLIST_FORK_URLS } = options
  const exclude = new Set((options.exclude ?? []).map((u) => String(u).trim()).filter(Boolean))
  const entries = loadChainlistCatalog(repoRoot)
  const chain = entries.find((entry) => Number(entry?.chainId) === chainId)
  if (!chain || !Array.isArray(chain.rpc)) {
    return []
  }

  const ranked = chain.rpc
    .filter((entry) => entry && typeof entry.url === 'string')
    .filter((entry) => isSuitableChainlistForkUrl(entry.url))
    .filter((entry) => !exclude.has(String(entry.url).trim()))
    .sort((a, b) => trackingRank(a) - trackingRank(b))

  return uniqNonEmptyHttpsUrls(ranked.map((entry) => entry.url)).slice(0, maxUrls)
}

/**
 * @param {'mainnet' | 'base'} mode
 * @param {{ repoRoot?: string, maxUrls?: number, exclude?: string[] }} [options]
 * @returns {string[]}
 */
export function getChainlistPublicRpcUrlsForAnvilMode(mode, options = {}) {
  const chainId = ANVIL_FORK_CHAIN_IDS[mode]
  if (!chainId) {
    return []
  }
  return getChainlistPublicRpcUrls({ ...options, chainId })
}
