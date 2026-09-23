/**
 * Anvil `--fork-url` resolution (archive / high-volume fork workload).
 *
 * Production rule: fork upstream is NOT the same as browser/backend quote RPC.
 * - Explicit `ANVIL_FORK_URL` / `ANVIL_FORK_URL_BASE` is preferred first, then other archive candidates
 *   (Alchemy / QuickNode / env RPC / curated public). Never collapse to a sole URL for local yarn/bootstrap —
 *   one TLS eof under Clash TUN used to hard-fail `AUTO_START_LOCAL_RPC_CHAIN` with “所有 fork-url 均不可用”.
 * - Mainnet: `MAINNET_RPC_URL` / `ETH_RPC_URL` / `RPC_URL_1` (incl. Infura archive from `.env.local`) are preserved.
 * - Base: `BASE_RPC_URL` / `RPC_URL_8453` (not `GRAPH_NODE_BASE_RPC_URL`); public fallbacks appended last.
 * - Mainnet/Base: hand-curated public fallbacks, then local chainlist.org/rpcs.json (filtered HTTPS, tracking-aware).
 *   - `ANVIL_PREFER_ENV_RPC_FOR_FORK=true` → preserved URLs tried first (pinned / archive local dev).
 *   - default → tried after QuickNode / public fallbacks (when TLS/401/403).
 * - Do not auto-select Graph Node URLs (indexing, not Anvil fork).
 */

import {
  ANVIL_FORK_CHAIN_IDS,
  getChainlistArchiveMainnetForkUrls,
  getChainlistPublicRpcUrls,
} from './chainlistRpcCatalog.mjs'
import { isFlakyPublicForkRpcUrl, isAnvilRuntimeUnsafeForkUrl } from './probeRpcUrl.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

/** Official Base fallbacks (aligned with backend FALLBACK_RPC_URLS[8453]); appended after env/archive URLs. */
const BASE_FORK_PUBLIC_FALLBACK_URLS = [
  'https://mainnet.base.org',
  'https://1rpc.io/base',
  'https://base.meowrpc.com',
]

/**
 * Mainnet public fallbacks (aligned with chainInfo / backend FALLBACK_RPC_URLS + Playwright Tenderly).
 * Appended after env/archive URLs so local dev survives Infura TLS / Alchemy 403 / stale tokens.
 */
/** Archive-stable endpoints pinned before chainlist-derived fallbacks. */
export const E2E_MAINNET_FORK_PRIORITY_URLS = [
  // Live probe 2026-07-26: publicnode passes Node bootstrap then 403s Anvil lazy fill mid-suite.
  'https://rpc.mevblocker.io',
  'https://cloudflare-eth.com',
  'https://eth-mainnet.g.alchemy.com/v2/demo',
  'https://api.securerpc.com/v1',
  'https://eth.llamarpc.com',
  // Flaky under Anvil prepare / Permit2 load — kept as late fallbacks only.
  'https://ethereum.publicnode.com',
  'https://ethereum-rpc.publicnode.com',
  'https://eth-mainnet.public.blastapi.io',
]

/**
 * Playwright E2E mainnet public fallbacks from local chainlist.org/rpcs.json (archive hosts only),
 * with flaky providers (drpc, blastapi, ankr, …) demoted after stable chainlist entries.
 *
 * @param {string} [repoRoot]
 * @returns {string[]}
 */
export function buildMainnetForkPublicFallbackUrlsE2e(repoRoot = getRepoRootDir()) {
  const fromChainlist = getChainlistArchiveMainnetForkUrls({ repoRoot, maxUrls: 16 })
  const priority = E2E_MAINNET_FORK_PRIORITY_URLS
  const stable = fromChainlist.filter((u) => !priority.includes(u) && !isFlakyPublicForkRpcUrl(u))
  const flaky = fromChainlist.filter((u) => !priority.includes(u) && isFlakyPublicForkRpcUrl(u))
  return uniqNonEmptyUrls([...priority, ...stable, ...flaky]).filter((url) => !isAnvilRuntimeUnsafeForkUrl(url))
}

export const MAINNET_FORK_PUBLIC_FALLBACK_URLS_E2E = buildMainnetForkPublicFallbackUrlsE2e()

export const MAINNET_FORK_PUBLIC_FALLBACK_URLS = [
  // Prefer Anvil-safe keyless endpoints (ankr requires API key; blastapi/gateway.fm TLS-eof under Anvil reqwest).
  'https://cloudflare-eth.com',
  'https://1rpc.io/eth',
  'https://ethereum.publicnode.com',
  'https://rpc.mevblocker.io',
  'https://eth.llamarpc.com',
  'https://eth.drpc.org',
  // Late / flaky — kept last; Anvil filter strips blastapi + gateway.fm via isAnvilRuntimeUnsafeForkUrl.
  'https://rpc.ankr.com/eth',
  'https://eth-mainnet.public.blastapi.io',
]

/**
 * @param {string[]} primary
 * @param {string[]} curated
 * @param {{ chainId: number, exclude?: string[] }} chainlistOptions
 * @returns {string[]}
 */
function appendCuratedAndChainlistFallbacks(primary, curated, chainlistOptions) {
  const exclude = uniqNonEmptyUrls([...primary, ...curated])
  const fromChainlist = getChainlistPublicRpcUrls({
    chainId: chainlistOptions.chainId,
    repoRoot: chainlistOptions.repoRoot ?? getRepoRootDir(),
    exclude,
  })
  return uniqNonEmptyUrls([...primary, ...curated, ...fromChainlist])
}

/** @param {string[]} urls */
export function uniqNonEmptyUrls(urls) {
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

export function isInfuraRpcUrl(url) {
  return /infura\.io/i.test(String(url))
}

/**
 * Hosts that pass Node `fetch` archive probes but fail under Anvil (Foundry reqwest) lazy state load.
 * Never auto-select as `--fork-url` (explicit `ANVIL_FORK_URL` still allowed).
 * @see isAnvilRuntimeUnsafeForkUrl in probeRpcUrl.mjs
 */
export { isAnvilRuntimeUnsafeForkUrl } from './probeRpcUrl.mjs'

/** Infura, rate-limited tiers, and archive hosts that fail Anvil genesis at pinned mainnet block. */
export function isRejectedPlaywrightE2eForkUrl(url) {
  const u = String(url)
  return isInfuraRpcUrl(u) || isFlakyPublicForkRpcUrl(u) || /1rpc\.io\/eth/i.test(u)
}

/**
 * Anvil fork issues high-volume archive RPC; Infura free/low tiers 429 under genesis + prepare.
 * When any non-Infura candidate exists, try those first and keep Infura as fallback only.
 *
 * @param {string[]} urls
 * @returns {string[]}
 */
export function demoteInfuraWhenAlternativesExist(urls) {
  const list = uniqNonEmptyUrls(urls)
  const nonInfura = list.filter((u) => !isInfuraRpcUrl(u))
  const infura = list.filter((u) => isInfuraRpcUrl(u))
  if (nonInfura.length === 0) {
    return list
  }
  return uniqNonEmptyUrls([...nonInfura, ...infura])
}

/** Graph-node / indexing Infura endpoints are not valid Anvil fork upstreams. */
export function isGraphNodeStyleUrl(url) {
  const u = String(url)
  return u.includes('GRAPH_NODE') || /graph-node|thegraph/i.test(u)
}

/**
 * Archive fork candidate filter.
 * Strips Infura from the auto chain unless listed in `preserve` (user MAINNET_RPC_URL / ETH_RPC_URL).
 *
 * @param {string[]} urls
 * @param {{ preserve?: string[], preferPreservedFirst?: boolean }} [options]
 */
export function filterArchiveForkCandidates(urls, options = {}) {
  const preserve = uniqNonEmptyUrls(options.preserve ?? [])
  const preserveSet = new Set(preserve)
  const list = uniqNonEmptyUrls(urls.filter(Boolean))
  const nonInfura = list.filter((u) => !isInfuraRpcUrl(u))
  const preservedInfura = uniqNonEmptyUrls([
    ...list.filter((u) => isInfuraRpcUrl(u) && preserveSet.has(u)),
    ...preserve.filter((u) => isInfuraRpcUrl(u)),
  ])

  if (nonInfura.length === 0) {
    return preservedInfura.length > 0 ? preservedInfura : list
  }

  if (preservedInfura.length === 0) {
    return nonInfura
  }

  return options.preferPreservedFirst
    ? uniqNonEmptyUrls([...preservedInfura, ...nonInfura])
    : uniqNonEmptyUrls([...nonInfura, ...preservedInfura])
}

/**
 * Pin-refresh / archive probes: keep env / `ANVIL_FORK_URL` first, but always append
 * curated (+ chainlist) public fallbacks. Explicit fork URL must stay sole Anvil spawn
 * preference; a single Alchemy tip RPC that flakes on historical state must not kill
 * `yarn dev` `--require-all-chains` bootstrap.
 *
 * @param {'mainnet' | 'base'} mode
 * @param {string[]} primaryUrls
 * @param {{ repoRoot?: string, playwrightE2e?: boolean }} [options]
 * @returns {string[]}
 */
export function expandAnvilForkUrlCandidatesForPinnedRefresh(mode, primaryUrls, options = {}) {
  const repoRoot = options.repoRoot ?? getRepoRootDir()
  const primary = uniqNonEmptyUrls(primaryUrls ?? [])
  if (mode === 'base') {
    return demoteInfuraWhenAlternativesExist(
      appendCuratedAndChainlistFallbacks(primary, BASE_FORK_PUBLIC_FALLBACK_URLS, {
        chainId: ANVIL_FORK_CHAIN_IDS.base,
        repoRoot,
      }),
    ).filter((url) => !isAnvilRuntimeUnsafeForkUrl(url))
  }
  const publicFallbacks = options.playwrightE2e
    ? MAINNET_FORK_PUBLIC_FALLBACK_URLS_E2E
    : MAINNET_FORK_PUBLIC_FALLBACK_URLS
  return demoteInfuraWhenAlternativesExist(
    appendCuratedAndChainlistFallbacks(primary, publicFallbacks, {
      chainId: ANVIL_FORK_CHAIN_IDS.mainnet,
      repoRoot,
    }),
  ).filter((url) => !isAnvilRuntimeUnsafeForkUrl(url))
}

/**
 * @param {{ mode: 'mainnet' | 'base', env: Record<string, string>, preferEnvRpc: boolean, quickNodeUrl: string | null, playwrightE2e?: boolean, repoRoot?: string }} input
 * @returns {string[]}
 */
export function resolveAnvilForkUrlCandidates(input) {
  const { mode, env, preferEnvRpc, quickNodeUrl, playwrightE2e, repoRoot = getRepoRootDir() } = input
  const pick = (...keys) => {
    for (const key of keys) {
      const v = env[key]
      if (v != null && String(v).trim() !== '') return String(v).trim()
    }
    return ''
  }

  if (mode === 'base') {
    const explicitBase = pick('ANVIL_FORK_URL_BASE')
    const baseDedicated = pick('BASE_RPC_URL', 'RPC_URL_8453')
    const publicBase = pick('REACT_APP_RPC_URL_8453', 'REACT_APP_BASE_RPC_URL')
    // Same Alchemy key often covers Base; derive when only ethereum URL is configured.
    const alchemyEth = pick('REACT_APP_ALCHEMY_ETHEREUM_RPC', 'ALCHEMY_ETHEREUM_RPC')
    const alchemyBase =
      pick('REACT_APP_ALCHEMY_BASE_RPC', 'ALCHEMY_BASE_RPC') ||
      (alchemyEth.includes('eth-mainnet.g.alchemy.com')
        ? alchemyEth.replace('eth-mainnet.g.alchemy.com', 'base-mainnet.g.alchemy.com')
        : '')
    const preserve = uniqNonEmptyUrls([pick('BASE_RPC_URL'), pick('RPC_URL_8453')].filter(Boolean))
    // Prefer authenticated providers (QuickNode / Alchemy) before public BASE_RPC_URL — Anvil reqwest
    // often tls-eofs on public Base hosts under Clash TUN while quiknode.pro succeeds.
    const ordered = preferEnvRpc
      ? uniqNonEmptyUrls([quickNodeUrl, alchemyBase, baseDedicated, publicBase])
      : uniqNonEmptyUrls([quickNodeUrl, alchemyBase, publicBase, baseDedicated])
    const filtered = filterArchiveForkCandidates(ordered, {
      preserve,
      preferPreservedFirst: preferEnvRpc,
    })
    const curated = demoteInfuraWhenAlternativesExist(
      appendCuratedAndChainlistFallbacks(filtered, BASE_FORK_PUBLIC_FALLBACK_URLS, {
        chainId: ANVIL_FORK_CHAIN_IDS.base,
        repoRoot,
      }),
    ).filter((url) => !isAnvilRuntimeUnsafeForkUrl(url))
    return explicitBase ? uniqNonEmptyUrls([explicitBase, ...curated]) : curated
  }

  const publicFallbacks = playwrightE2e
    ? MAINNET_FORK_PUBLIC_FALLBACK_URLS_E2E
    : MAINNET_FORK_PUBLIC_FALLBACK_URLS

  // Playwright: never collapse to sole `.env.local` ANVIL_FORK_URL (often QuikNode).
  // `start-anvil-e2e.mjs` deletes process ANVIL_FORK_URL, but `run-anvil-fork` re-merges
  // file env and used to return [quiknode] only — anvil.exe then TLS-fails under Clash TUN
  // with no fallback. Honor only PLAYWRIGHT_ANVIL_FORK_URL, and always keep E2E fallbacks.
  if (playwrightE2e) {
    const playwrightFork = pick('PLAYWRIGHT_ANVIL_FORK_URL')
    if (playwrightFork && !isRejectedPlaywrightE2eForkUrl(playwrightFork)) {
      return uniqNonEmptyUrls([playwrightFork, ...publicFallbacks]).filter(
        (url) => !isRejectedPlaywrightE2eForkUrl(url),
      )
    }
  }

  const explicit = playwrightE2e ? '' : pick('ANVIL_FORK_URL')
  const alchemy = pick('REACT_APP_ALCHEMY_ETHEREUM_RPC')
  const chainstack = pick('CHAINSTACK_ETHEREUM_RPC_URL')
  const mainnetDedicated = pick('MAINNET_RPC_URL', 'RPC_URL_1', 'ETH_RPC_URL')

  const ordered = preferEnvRpc
    ? uniqNonEmptyUrls([mainnetDedicated, alchemy, chainstack, quickNodeUrl])
    : uniqNonEmptyUrls([quickNodeUrl, alchemy, chainstack, mainnetDedicated])

  let filtered = filterArchiveForkCandidates(ordered, {
    preserve: mainnetDedicated ? [mainnetDedicated] : [],
    preferPreservedFirst: preferEnvRpc,
  })

  // Playwright: stable public archive RPCs only — rejected tiers fail genesis or 429 under Permit2 load.
  if (playwrightE2e) {
    return uniqNonEmptyUrls([...publicFallbacks, ...filtered]).filter(
      (url) => !isRejectedPlaywrightE2eForkUrl(url),
    )
  }

  // Local yarn dev / bootstrap: never auto-select Anvil-unsafe hosts (Tenderly TLS eof under lazy load).
  // Explicit ANVIL_FORK_URL stays first (even Infura); demote only applies to auto candidates.
  const curated = demoteInfuraWhenAlternativesExist(
    appendCuratedAndChainlistFallbacks(filtered, publicFallbacks, {
      chainId: ANVIL_FORK_CHAIN_IDS.mainnet,
      repoRoot,
    }),
  ).filter((url) => !isAnvilRuntimeUnsafeForkUrl(url))
  return explicit ? uniqNonEmptyUrls([explicit, ...curated]) : curated
}
