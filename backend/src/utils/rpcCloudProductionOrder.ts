/**
 * Cloud-production RPC ordering closed-loop (Default → EXTRA).
 *
 * Official Uniswap / local-cloud parity:
 * - No `RPC_LOCAL_NODE_EXCLUSIVE` (would truncate to loopback when Anvil is pinned)
 * - No `REACT_APP_LOCAL_ANVIL_FORK` / per-chain Anvil pins / `RPC_LOCAL_NODE_URL`
 * - Within {@link getOrderedRpcUrls}: env → QuickNode → {@link FALLBACK_RPC_URLS} (Default)
 *   → {@link FALLBACK_RPC_URLS_EXTRA} (Fallback) → chainlist
 * - {@link FALLBACK_RPC_URLS_EXTRA} for FE Fallback chains must equal
 *   `CHAIN_RPC_URLS_BY_CHAIN` Fallback.http minus Default (production definition)
 *
 * This module is the single source for applying that env overlay and asserting
 * Default-before-EXTRA + chainInfo Fallback parity so tests, CLI verify, and docs stay aligned.
 */

import { Chain } from '../types/chain.js'
import { CHAIN_RPC_URLS_BY_CHAIN, RPCType } from '../types/chainInfo.types.js'
import { ChainId } from '../types/tradingApi.js'
import {
  BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS,
  FALLBACK_RPC_URLS,
  FALLBACK_RPC_URLS_EXTRA,
  getOrderedRpcUrls,
} from './rpcConfig.js'

/** Trading API numeric chainId → GraphQL Chain enum for CHAIN_RPC_URLS_BY_CHAIN lookup. */
const TRADING_CHAIN_ID_TO_CHAIN_ENUM: Partial<Record<number, Chain>> = {
  [ChainId._1]: Chain.Ethereum,
  [ChainId._10]: Chain.Optimism,
  [ChainId._8453]: Chain.Base,
  [ChainId._42161]: Chain.Arbitrum,
  [ChainId._43114]: Chain.Avalanche,
  [ChainId._7777777]: Chain.Zora,
  [ChainId._11155111]: Chain.EthereumSepolia,
}

/** Env keys that overlay local E2E Anvil onto the cloud ordered list. */
export const CLOUD_PRODUCTION_RPC_OVERLAY_ENV_KEYS = [
  'RPC_LOCAL_NODE_EXCLUSIVE',
  'REACT_APP_LOCAL_ANVIL_FORK',
  'REACT_APP_LOCAL_ANVIL_RPC_1',
  'REACT_APP_LOCAL_ANVIL_RPC_8453',
  'RPC_LOCAL_NODE_URL',
] as const

export type CloudProductionRpcOverlayEnvKey =
  (typeof CLOUD_PRODUCTION_RPC_OVERLAY_ENV_KEYS)[number]

export type CloudDefaultExtraChainSpec = {
  chainId: number
  defaultUrl: string
  extraUrls: readonly string[]
}

/**
 * Every Trading API chain that publishes FALLBACK Default + EXTRA (chainInfo Fallback parity).
 * Used as the closed-loop matrix for cloud Default → EXTRA.
 */
export function listCloudDefaultExtraChains(): CloudDefaultExtraChainSpec[] {
  const specs: CloudDefaultExtraChainSpec[] = []
  for (const [key, extra] of Object.entries(FALLBACK_RPC_URLS_EXTRA)) {
    if (!extra || extra.length === 0) {
      continue
    }
    const chainId = Number(key)
    const defaultUrl = FALLBACK_RPC_URLS[chainId as ChainId]
    if (!defaultUrl) {
      continue
    }
    specs.push({ chainId, defaultUrl, extraUrls: extra })
  }
  return specs.sort((a, b) => a.chainId - b.chainId)
}

/**
 * Production Fallback remainder for `chainId`:
 * `CHAIN_RPC_URLS_BY_CHAIN[RPCType.Fallback].http` minus {@link FALLBACK_RPC_URLS} Default.
 * Returns `null` when FE has no Fallback (backend-only EXTRA allowed).
 */
export function expectedExtraFromChainInfoFallback(chainId: number): string[] | null {
  const chainEnum = TRADING_CHAIN_ID_TO_CHAIN_ENUM[chainId]
  if (!chainEnum) {
    return null
  }
  const fallbackHttp = CHAIN_RPC_URLS_BY_CHAIN[chainEnum]?.[RPCType.Fallback]?.http
  if (!fallbackHttp || fallbackHttp.length === 0) {
    return null
  }
  const defaultUrl = FALLBACK_RPC_URLS[chainId as ChainId]
  return fallbackHttp.filter((url) => url !== defaultUrl)
}

/**
 * Assert EXTRA equals production chainInfo Fallback remainder for every FE Fallback chain;
 * backend-only EXTRA chains must be exactly {@link BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS}.
 */
export function assertFallbacksExtraMatchesProductionDefinitions(): void {
  const backendOnly = new Set(BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS)
  const extraKeys = Object.keys(FALLBACK_RPC_URLS_EXTRA)
    .map(Number)
    .filter((id) => (FALLBACK_RPC_URLS_EXTRA[id as ChainId]?.length ?? 0) > 0)
    .sort((a, b) => a - b)

  for (const chainId of extraKeys) {
    const actual = FALLBACK_RPC_URLS_EXTRA[chainId as ChainId] ?? []
    const expected = expectedExtraFromChainInfoFallback(chainId)
    if (expected === null) {
      if (!backendOnly.has(chainId)) {
        throw new Error(
          `FALLBACK_RPC_URLS_EXTRA chainId=${chainId} has no FE Fallback but is not listed in BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS`,
        )
      }
      continue
    }
    if (backendOnly.has(chainId)) {
      throw new Error(
        `FALLBACK_RPC_URLS_EXTRA chainId=${chainId} has FE Fallback — remove from BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS`,
      )
    }
    if (actual.length !== expected.length || actual.some((url, i) => url !== expected[i])) {
      throw new Error(
        `FALLBACK_RPC_URLS_EXTRA chainId=${chainId} must match production Fallback remainder.\n` +
          `  expected: ${JSON.stringify(expected)}\n` +
          `  actual:   ${JSON.stringify(actual)}`,
      )
    }
  }

  for (const chainId of BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS) {
    if (!extraKeys.includes(chainId)) {
      throw new Error(
        `BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS includes chainId=${chainId} but FALLBACK_RPC_URLS_EXTRA has no entries`,
      )
    }
  }

  // Every CHAIN_RPC_URLS_BY_CHAIN Fallback with a Trading API Default must appear in EXTRA (or empty remainder).
  for (const [chainIdStr, chainEnum] of Object.entries(TRADING_CHAIN_ID_TO_CHAIN_ENUM)) {
    const chainId = Number(chainIdStr)
    const expected = expectedExtraFromChainInfoFallback(chainId)
    if (expected === null || expected.length === 0) {
      continue
    }
    if (!FALLBACK_RPC_URLS[chainId as ChainId]) {
      throw new Error(
        `production Fallback remainder for chainId=${chainId} (${chainEnum}) but FALLBACK_RPC_URLS Default is missing`,
      )
    }
    const actual = FALLBACK_RPC_URLS_EXTRA[chainId as ChainId]
    if (!actual || actual.length === 0) {
      throw new Error(
        `production chainInfo Fallback remainder for chainId=${chainId} missing from FALLBACK_RPC_URLS_EXTRA: ${JSON.stringify(expected)}`,
      )
    }
  }
}

/**
 * Snapshot + clear Anvil/exclusive overlays. Returns restore().
 * Safe for nested use if callers only restore their own snapshot.
 */
export function applyCloudProductionRpcEnv(): () => void {
  const env = process.env as Record<string, string | undefined>
  const saved: Record<string, string | undefined> = {}
  for (const key of CLOUD_PRODUCTION_RPC_OVERLAY_ENV_KEYS) {
    saved[key] = env[key]
    delete env[key]
  }
  return () => {
    for (const key of CLOUD_PRODUCTION_RPC_OVERLAY_ENV_KEYS) {
      if (saved[key] !== undefined) {
        env[key] = saved[key]
      } else {
        delete env[key]
      }
    }
  }
}

/** Run `fn` under cloud-production RPC env (no exclusive Anvil / fork pins). */
export function withCloudProductionRpcEnv(fn: () => void): void {
  const restore = applyCloudProductionRpcEnv()
  try {
    fn()
  } finally {
    restore()
  }
}

export type DefaultBeforeExtraResult = {
  defaultUrl: string
  defaultIndex: number
  extraUrls: readonly string[]
  firstExtraIndex: number
}

/**
 * Locate Default and first EXTRA URL in an ordered list.
 * Throws if Default or any EXTRA entry is missing (cloud closed-loop failure).
 */
export function resolveDefaultBeforeExtra(
  urls: readonly string[],
  chainId: number,
): DefaultBeforeExtraResult {
  const defaultUrl = FALLBACK_RPC_URLS[chainId as ChainId]
  const extraUrls = FALLBACK_RPC_URLS_EXTRA[chainId as ChainId]
  if (!defaultUrl) {
    throw new Error(`cloud Default→EXTRA: missing FALLBACK_RPC_URLS for chainId=${chainId}`)
  }
  if (!extraUrls || extraUrls.length === 0) {
    throw new Error(`cloud Default→EXTRA: missing FALLBACK_RPC_URLS_EXTRA for chainId=${chainId}`)
  }

  const defaultIndex = urls.indexOf(defaultUrl)
  if (defaultIndex < 0) {
    throw new Error(
      `cloud Default→EXTRA: Default URL absent for chainId=${chainId}: ${defaultUrl} (urls=${urls.join(', ')})`,
    )
  }

  let firstExtraIndex = Number.POSITIVE_INFINITY
  for (const extra of extraUrls) {
    const idx = urls.indexOf(extra)
    if (idx < 0) {
      throw new Error(
        `cloud Default→EXTRA: EXTRA URL absent for chainId=${chainId}: ${extra} (urls=${urls.join(', ')})`,
      )
    }
    if (idx < firstExtraIndex) {
      firstExtraIndex = idx
    }
  }

  if (!(defaultIndex < firstExtraIndex)) {
    throw new Error(
      `cloud Default→EXTRA: Default must precede EXTRA for chainId=${chainId} ` +
        `(defaultIdx=${defaultIndex}, firstExtraIdx=${firstExtraIndex})`,
    )
  }

  return { defaultUrl, defaultIndex, extraUrls, firstExtraIndex }
}

/**
 * Full closed-loop step for one chain: cloud env → getOrderedRpcUrls → Default before EXTRA.
 * Also rejects Anvil-first lists (local overlay leak).
 */
export function verifyCloudProductionDefaultBeforeExtra(
  chainId: number,
  getOrdered: (id: number) => string[] = getOrderedRpcUrls,
): DefaultBeforeExtraResult {
  let result: DefaultBeforeExtraResult | undefined
  withCloudProductionRpcEnv(() => {
    const urls = getOrdered(chainId)
    if (urls.length === 0) {
      throw new Error(`cloud Default→EXTRA: empty ordered list for chainId=${chainId}`)
    }
    if (/127\.0\.0\.1|localhost/i.test(urls[0]!)) {
      throw new Error(
        `cloud Default→EXTRA: first URL is loopback for chainId=${chainId} (${urls[0]}) — Anvil overlay still active`,
      )
    }
    result = resolveDefaultBeforeExtra(urls, chainId)
  })
  if (!result) {
    throw new Error(`cloud Default→EXTRA: no result for chainId=${chainId}`)
  }
  return result
}

/**
 * Verify every chain in {@link listCloudDefaultExtraChains} under cloud-production env.
 * Returns per-chain results; throws on first failure.
 */
export function verifyAllCloudProductionDefaultBeforeExtra(
  getOrdered: (id: number) => string[] = getOrderedRpcUrls,
): DefaultBeforeExtraResult[] {
  assertFallbacksExtraMatchesProductionDefinitions()
  const results: DefaultBeforeExtraResult[] = []
  for (const spec of listCloudDefaultExtraChains()) {
    results.push(verifyCloudProductionDefaultBeforeExtra(spec.chainId, getOrdered))
  }
  return results
}
