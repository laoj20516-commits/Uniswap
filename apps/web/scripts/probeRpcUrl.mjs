/**
 * Lightweight JSON-RPC probe for fork URL selection (Node fetch — not anvil reqwest).
 */

import { probeForkArchiveStateCapability } from './forkArchiveStateProbe.mjs'

/** @param {string} url */
export function isFlakyPublicForkRpcUrl(url) {
  const u = String(url)
  return (
    /gateway\.tenderly\.co\/public/i.test(u) ||
    /ethereum-rpc\.publicnode\.com/i.test(u) ||
    /ethereum-public\.nodies\.app/i.test(u) ||
    /meowrpc\.com/i.test(u) ||
    /blastapi\.io/i.test(u) ||
    /rpc\.ankr\.com/i.test(u) ||
    /eth\.drpc\.org/i.test(u) ||
    // Diary 20260726: passes chainId/block/balance but Anvil lazy fill returns historical state N/A.
    /blockpi\.network/i.test(u) ||
    // Anvil lazy fill later returns 403 "Archive requests require a personal token" (allnodes).
    /ethereum\.publicnode\.com/i.test(u)
  )
}

/**
 * Hosts that pass Node `fetch` archive probes but fail under Anvil (Foundry reqwest) lazy state load.
 * Never treat as a successful fork probe candidate.
 * @see isAnvilRuntimeUnsafeForkUrl in probeRpcUrl.mjs
 *
 * Observed production failures:
 * - Tenderly public: TLS handshake eof on eth_getCode / eth_call
 * - blastapi public: TLS handshake eof when Anvil fills missing account/storage (Node fetch may still pass)
 * - rpc.eth.gateway.fm: TLS handshake eof / unexpected-eof under Anvil account+storage lazy fill
 *   (Node probe still passes chainId/block; do not select as `--fork-url`)
 */
export function isAnvilRuntimeUnsafeForkUrl(url) {
  const u = String(url)
  return (
    /gateway\.tenderly\.co\/public/i.test(u) ||
    /blastapi\.io/i.test(u) ||
    /rpc\.eth\.gateway\.fm/i.test(u)
  )
}

/** QuickNode multi-chain Base subdomain (requires Base/ChainPrism on the endpoint). */
export function isQuickNodeBaseForkUrl(url) {
  return /\.base-mainnet\.quiknode\.pro\//i.test(String(url))
}

/** @param {string} message */
export function isQuickNodeNetworkMismatchMessage(message) {
  const m = String(message)
  return /Network mismatch/i.test(m) || /ChainPrism/i.test(m)
}

/** @param {string} message */
export function isAnvilTlsHandshakeEofMessage(message) {
  return /tls handshake eof/i.test(String(message))
}

/**
 * Node preflight for QuickNode Base: drop endpoints that return 401 Network mismatch
 * (Ethereum-only endpoint without Base/ChainPrism) before Anvil burns TLS retries on public RPCs.
 *
 * @param {string[]} urls
 * @param {{ timeoutMs?: number, onMismatch?: (url: string) => void }} [options]
 * @returns {Promise<string[]>}
 */
export async function excludeQuickNodeBaseNetworkMismatchUrls(urls, options = {}) {
  const timeoutMs = options.timeoutMs ?? 8_000
  const out = []
  for (const url of urls) {
    if (!isQuickNodeBaseForkUrl(url)) {
      out.push(url)
      continue
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
        signal: controller.signal,
      })
      const text = await res.text()
      if (res.status === 401 || isQuickNodeNetworkMismatchMessage(text)) {
        options.onMismatch?.(url)
        continue
      }
      out.push(url)
    } catch {
      // Keep URL — Anvil may still succeed when Node TLS/proxy differs.
      out.push(url)
    } finally {
      clearTimeout(timer)
    }
  }
  return out
}

/**
 * Hand-curated archive fork hosts (E2E priority list). Skip strict `eth_getBalance` archive probe —
 * cloudflare and similar pass block lookup but fail balance-at-block under probe timeouts / policy.
 *
 * Do NOT list flaky free endpoints here (e.g. ethereum-rpc.publicnode.com): they often pass
 * eth_chainId / eth_getBlockByNumber but reject archive `eth_getBalance` (403 personal token /
 * pruned state), which then becomes Anvil `failed to create genesis` after a long wait.
 */
const CURATED_ARCHIVE_FORK_HOST_PATTERNS = [
  /cloudflare-eth\.com/i,
  /eth-mainnet\.g\.alchemy\.com\/v2\/demo/i,
  /api\.securerpc\.com/i,
  /eth\.llamarpc\.com/i,
  /1rpc\.io\/eth/i,
  // gateway.fm omitted — Anvil reqwest TLS eof (see isAnvilRuntimeUnsafeForkUrl)
]

/** @param {string} url */
export function isCuratedArchiveForkUrl(url) {
  return CURATED_ARCHIVE_FORK_HOST_PATTERNS.some((pattern) => pattern.test(String(url)))
}

/** Matches `ANVIL_EXTRA_FUNDED_ADDRESSES` default — archive `eth_getBalance` at pinned block. */
const ARCHIVE_PROBE_ADDRESS = '0xAAAA44272dc658575Ba38f43C438447dDED45358'

/** Foundry default account #0 and Permit2 E2E wallet — Anvil genesis reads these at `--fork-block-number`. */
export const FORK_BOOTSTRAP_PROBE_ADDRESSES = [
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
]

/** Multicall3 — always present on mainnet; Anvil lazy-loads code for eth_call paths like token reads. */
export const FORK_BOOTSTRAP_CODE_PROBE_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11'

/**
 * @param {string} rpcUrl
 * @param {string} blockNumberHex
 * @param {AbortSignal} signal
 * @param {string} address
 * @returns {Promise<boolean>}
 */
async function probeRpcArchiveCode(rpcUrl, blockNumberHex, signal, address) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 4,
      method: 'eth_getCode',
      params: [address, blockNumberHex],
    }),
    signal,
  })
  if (!res.ok) {
    return false
  }
  const body = await res.json()
  if (body?.error) {
    return false
  }
  const code = body?.result
  return typeof code === 'string' && code.startsWith('0x') && code.length > 2 && code !== '0x'
}

/**
 * @param {string} rpcUrl
 * @param {string} blockNumberHex
 * @param {AbortSignal} signal
 * @returns {Promise<boolean>}
 */
async function probeRpcArchiveBalance(rpcUrl, blockNumberHex, signal, address = ARCHIVE_PROBE_ADDRESS) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'eth_getBalance',
      params: [address, blockNumberHex],
    }),
    signal,
  })
  if (!res.ok) {
    return false
  }
  const body = await res.json()
  if (body?.error) {
    return false
  }
  return typeof body?.result === 'string'
}

/**
 * @param {string} rpcUrl
 * @param {{ expectedChainIdHex?: string, timeoutMs?: number, blockNumberHex?: string, requireForkBootstrap?: boolean, mode?: 'mainnet' | 'base' | number | string }} [options]
 * @returns {Promise<boolean>}
 */
export async function probeRpcUrl(rpcUrl, options = {}) {
  const {
    expectedChainIdHex,
    timeoutMs = 8_000,
    blockNumberHex,
    requireForkBootstrap = false,
    mode,
  } = options
  // Anvil (reqwest) fails TLS to Tenderly under archive load even when Node fetch probes pass.
  if (isAnvilRuntimeUnsafeForkUrl(rpcUrl)) {
    return false
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: controller.signal,
    })
    if (!res.ok) {
      return false
    }
    const body = await res.json()
    if (!body?.result || typeof body.result !== 'string') {
      return false
    }
    if (expectedChainIdHex && body.result.toLowerCase() !== expectedChainIdHex.toLowerCase()) {
      return false
    }
    if (blockNumberHex) {
      const blockRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'eth_getBlockByNumber',
          params: [blockNumberHex, false],
        }),
        signal: controller.signal,
      })
      if (!blockRes.ok) {
        return false
      }
      const blockBody = await blockRes.json()
      if (!blockBody?.result?.number) {
        return false
      }
      const archiveAddresses = requireForkBootstrap
        ? FORK_BOOTSTRAP_PROBE_ADDRESSES
        : [ARCHIVE_PROBE_ADDRESS]
      const needsArchiveBalance =
        requireForkBootstrap || !isCuratedArchiveForkUrl(rpcUrl)
      if (needsArchiveBalance) {
        for (const archiveAddress of archiveAddresses) {
          if (
            !(await probeRpcArchiveBalance(rpcUrl, blockNumberHex, controller.signal, archiveAddress))
          ) {
            return false
          }
        }
      }
      // Align with Anvil lazy eth_getCode on Multicall3 (token/multicall paths in the UI).
      if (
        requireForkBootstrap &&
        !(await probeRpcArchiveCode(
          rpcUrl,
          blockNumberHex,
          controller.signal,
          FORK_BOOTSTRAP_CODE_PROBE_ADDRESS,
        ))
      ) {
        return false
      }
      // Archive storage + ERC-20 eth_call — catches pruned hosts that pass balance/code probes.
      if (requireForkBootstrap) {
        const archiveState = await probeForkArchiveStateCapability(rpcUrl, {
          blockTag: blockNumberHex,
          signal: controller.signal,
          mode,
        })
        if (!archiveState.ok) {
          return false
        }
      }
    }
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Probe candidates and move responsive URLs first (cap probes for startup latency).
 * When `preserveFirstUrls` is set (ANVIL_PREFER_ENV_RPC_FOR_FORK), env/archive URLs that pass
 * probe stay ahead of public fallbacks even if a public URL responds faster to eth_chainId.
 *
 * @param {string[]} urls
 * @param {{ expectedChainIdHex?: string, maxProbes?: number, timeoutMs?: number, blockNumberHex?: string, preserveFirstUrls?: string[], preserveCandidateOrder?: boolean, requireForkBootstrap?: boolean, mode?: 'mainnet' | 'base' | number | string }} [options]
 * @returns {Promise<string[]>}
 */
export async function reorderForkUrlsByProbe(urls, options = {}) {
  const {
    expectedChainIdHex,
    maxProbes = 16,
    timeoutMs = 8_000,
    blockNumberHex,
    preserveFirstUrls = [],
    preserveCandidateOrder = false,
    requireForkBootstrap = false,
    mode,
  } = options
  const list = urls.filter(Boolean)
  if (list.length <= 1) {
    return list
  }

  const probeTargets = list.slice(0, maxProbes)
  const tail = list.slice(maxProbes)
  const results = await Promise.all(
    probeTargets.map(async (url) => ({
      url,
      ok: await probeRpcUrl(url, {
        expectedChainIdHex,
        timeoutMs,
        blockNumberHex,
        requireForkBootstrap,
        mode,
      }),
    })),
  )

  const working = results.filter((r) => r.ok).map((r) => r.url)
  const failed = results.filter((r) => !r.ok).map((r) => r.url)

  if (preserveCandidateOrder) {
    const probeTargetSet = new Set(probeTargets)
    const failedSet = new Set(failed)
    const seen = new Set()
    const out = []
    for (const url of [...list, ...tail]) {
      if (seen.has(url)) continue
      if (probeTargetSet.has(url) && failedSet.has(url)) continue
      seen.add(url)
      out.push(url)
    }
    for (const url of list) {
      if (seen.has(url)) continue
      if (probeTargetSet.has(url) && failedSet.has(url)) {
        seen.add(url)
        out.push(url)
      }
    }
    return out
  }

  const preserveWorking = preserveFirstUrls.filter((url) => working.includes(url))
  const preserveStable = preserveWorking.filter((url) => !isFlakyPublicForkRpcUrl(url))
  const preserveFlaky = preserveWorking.filter((url) => isFlakyPublicForkRpcUrl(url))
  const otherWorking = working.filter((url) => !preserveWorking.includes(url))
  const isFlakyPublic = isFlakyPublicForkRpcUrl
  const stableWorking = otherWorking.filter((url) => !isFlakyPublic(url))
  const flakyWorking = otherWorking.filter((url) => isFlakyPublic(url))

  const seen = new Set()
  const out = []
  for (const url of [
    ...preserveStable,
    ...stableWorking,
    ...preserveFlaky,
    ...flakyWorking,
    ...failed,
    ...tail,
  ]) {
    if (seen.has(url)) continue
    seen.add(url)
    out.push(url)
  }
  return out
}
