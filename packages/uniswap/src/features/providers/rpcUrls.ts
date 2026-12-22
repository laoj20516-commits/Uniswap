import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import type { UniverseChainInfo } from 'uniswap/src/features/chains/types'
import {
  isUniverseChainId,
  RPCType,
  SUPPORTED_CHAIN_IDS,
  UniverseChainId,
} from 'uniswap/src/features/chains/types'
import { readReactAppEnvVar } from 'utilities/src/environment/env'

const ORDERED_RPC_TYPES: RPCType[] = [
  RPCType.Interface,
  RPCType.Default,
  RPCType.PublicAlt,
  RPCType.Public,
  RPCType.Fallback,
  RPCType.Private,
]

/**
 * Per-chain `REACT_APP_RPC_URL_<chainId>` for CRA DefinePlugin inlining.
 * Keys = EVM entries of `SUPPORTED_CHAIN_IDS` (same set as `apps/web` `RPC_PROVIDERS`, minus Solana).
 * Solana uses `REACT_APP_SOLANA_RPC_URL` (see `svm/info/solana.ts` / `useSolanaWeb`).
 */
const REACT_APP_RPC_URL_BY_CHAIN = {
  [UniverseChainId.Mainnet]: 'REACT_APP_RPC_URL_1',
  [UniverseChainId.Unichain]: 'REACT_APP_RPC_URL_130',
  [UniverseChainId.Polygon]: 'REACT_APP_RPC_URL_137',
  [UniverseChainId.ArbitrumOne]: 'REACT_APP_RPC_URL_42161',
  [UniverseChainId.Optimism]: 'REACT_APP_RPC_URL_10',
  [UniverseChainId.Base]: 'REACT_APP_RPC_URL_8453',
  [UniverseChainId.Bnb]: 'REACT_APP_RPC_URL_56',
  [UniverseChainId.Blast]: 'REACT_APP_RPC_URL_81457',
  [UniverseChainId.Avalanche]: 'REACT_APP_RPC_URL_43114',
  [UniverseChainId.Celo]: 'REACT_APP_RPC_URL_42220',
  [UniverseChainId.WorldChain]: 'REACT_APP_RPC_URL_480',
  [UniverseChainId.Soneium]: 'REACT_APP_RPC_URL_1868',
  [UniverseChainId.Zora]: 'REACT_APP_RPC_URL_7777777',
  [UniverseChainId.Zksync]: 'REACT_APP_RPC_URL_324',
  [UniverseChainId.Monad]: 'REACT_APP_RPC_URL_143',
} as const

type SupportedEvmChainIdForRpcUrl = keyof typeof REACT_APP_RPC_URL_BY_CHAIN

type ReactAppRpcUrlChainEnvKey = (typeof REACT_APP_RPC_URL_BY_CHAIN)[SupportedEvmChainIdForRpcUrl]

type ReactAppRpcEnvKey =
  | 'REACT_APP_RPC_USE_BACKEND_PROXY'
  | 'REACT_APP_RPC_PROXY_APPEND_FALLBACKS'
  | 'REACT_APP_LOCAL_ANVIL_FORK'
  | 'REACT_APP_LOCAL_ANVIL_RPC_1'
  | 'REACT_APP_LOCAL_ANVIL_RPC_8453'
  | 'REACT_APP_RPC_URL'
  | 'REACT_APP_SOLANA_RPC_URL'
  | ReactAppRpcUrlChainEnvKey

/**
 * Static accessors so CRA DefinePlugin inlines `REACT_APP_*` at build time
 * (same dual-read pattern as `isPlaywrightEnv` in utilities).
 * Dynamic `readReactAppEnvVar` keeps Jest mutations working.
 */
const REACT_APP_RPC_STATIC: Record<ReactAppRpcEnvKey, () => string | undefined> = {
  REACT_APP_RPC_USE_BACKEND_PROXY: () => process.env.REACT_APP_RPC_USE_BACKEND_PROXY,
  REACT_APP_RPC_PROXY_APPEND_FALLBACKS: () => process.env.REACT_APP_RPC_PROXY_APPEND_FALLBACKS,
  REACT_APP_LOCAL_ANVIL_FORK: () => process.env.REACT_APP_LOCAL_ANVIL_FORK,
  REACT_APP_LOCAL_ANVIL_RPC_1: () => process.env.REACT_APP_LOCAL_ANVIL_RPC_1,
  REACT_APP_LOCAL_ANVIL_RPC_8453: () => process.env.REACT_APP_LOCAL_ANVIL_RPC_8453,
  REACT_APP_RPC_URL: () => process.env.REACT_APP_RPC_URL,
  REACT_APP_SOLANA_RPC_URL: () => process.env.REACT_APP_SOLANA_RPC_URL,
  REACT_APP_RPC_URL_1: () => process.env.REACT_APP_RPC_URL_1,
  REACT_APP_RPC_URL_10: () => process.env.REACT_APP_RPC_URL_10,
  REACT_APP_RPC_URL_56: () => process.env.REACT_APP_RPC_URL_56,
  REACT_APP_RPC_URL_130: () => process.env.REACT_APP_RPC_URL_130,
  REACT_APP_RPC_URL_137: () => process.env.REACT_APP_RPC_URL_137,
  REACT_APP_RPC_URL_143: () => process.env.REACT_APP_RPC_URL_143,
  REACT_APP_RPC_URL_324: () => process.env.REACT_APP_RPC_URL_324,
  REACT_APP_RPC_URL_480: () => process.env.REACT_APP_RPC_URL_480,
  REACT_APP_RPC_URL_1868: () => process.env.REACT_APP_RPC_URL_1868,
  REACT_APP_RPC_URL_8453: () => process.env.REACT_APP_RPC_URL_8453,
  REACT_APP_RPC_URL_42161: () => process.env.REACT_APP_RPC_URL_42161,
  REACT_APP_RPC_URL_42220: () => process.env.REACT_APP_RPC_URL_42220,
  REACT_APP_RPC_URL_43114: () => process.env.REACT_APP_RPC_URL_43114,
  REACT_APP_RPC_URL_81457: () => process.env.REACT_APP_RPC_URL_81457,
  REACT_APP_RPC_URL_7777777: () => process.env.REACT_APP_RPC_URL_7777777,
}

function trimEnv(value: string | undefined): string {
  return value?.trim() ?? ''
}

/** Dual-read `REACT_APP_*` for RPC: runtime/Jest first, then CRA-inlined static access. */
export function readReactAppRpcEnv(name: ReactAppRpcEnvKey): string {
  return trimEnv(readReactAppEnvVar(name)) || trimEnv(REACT_APP_RPC_STATIC[name]())
}

function shouldAppendDirectRpcFallbacksWhenProxyEnabled(): boolean {
  return readReactAppRpcEnv('REACT_APP_RPC_PROXY_APPEND_FALLBACKS') === 'true'
}

export function isBackendRpcProxyEnabled(): boolean {
  return readReactAppRpcEnv('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true'
}

export function getRpcProxyUrl(chainId: number): string {
  return `/api/rpc?chainId=${chainId}`
}

/** Proxy-first with optional browser-direct escape hatch via `REACT_APP_RPC_URL_*`. */
function getProxyUrlWithReactAppDirectFallback(chainId: number): string[] {
  const proxyUrl = getRpcProxyUrl(chainId)
  const direct = getReactAppRpcUrlOverride(chainId)
  if (direct && direct !== proxyUrl) {
    return [proxyUrl, direct]
  }
  return [proxyUrl]
}

function getLocalAnvilForkRpcUrl(chainId: number): string | null {
  if (readReactAppRpcEnv('REACT_APP_LOCAL_ANVIL_FORK') !== 'true') {
    return null
  }
  if (chainId === 1) {
    return readReactAppRpcEnv('REACT_APP_LOCAL_ANVIL_RPC_1') || 'http://127.0.0.1:8545'
  }
  // Base requires explicit REACT_APP_LOCAL_ANVIL_RPC_8453 (mainnet-only stacks omit :8546).
  if (chainId === 8453) {
    return readReactAppRpcEnv('REACT_APP_LOCAL_ANVIL_RPC_8453') || null
  }
  return null
}

function isSupportedEvmChainIdForRpcUrl(chainId: UniverseChainId): chainId is SupportedEvmChainIdForRpcUrl {
  return Object.prototype.hasOwnProperty.call(REACT_APP_RPC_URL_BY_CHAIN, chainId)
}

/** Test / audit: EVM override map stays aligned with `RPC_PROVIDERS` chain set. */
export function getSupportedEvmChainIdsForReactAppRpcUrl(): readonly SupportedEvmChainIdForRpcUrl[] {
  return Object.keys(REACT_APP_RPC_URL_BY_CHAIN).map((id) => Number(id) as SupportedEvmChainIdForRpcUrl)
}

export function listSupportedChainIdsMissingReactAppRpcUrlMapping(): UniverseChainId[] {
  return SUPPORTED_CHAIN_IDS.filter(
    (id) => id !== UniverseChainId.Solana && !isSupportedEvmChainIdForRpcUrl(id),
  )
}

/**
 * Browser-direct override:
 * - EVM (`SUPPORTED_CHAIN_IDS` minus Solana): `REACT_APP_RPC_URL_<id>` (+ Mainnet `REACT_APP_RPC_URL`)
 * - Solana: `REACT_APP_SOLANA_RPC_URL` (aligned with `svm/info/solana.ts` / `useSolanaWeb`)
 * - Testnets / other: no env override here (use chainInfo only)
 */
export function getReactAppRpcUrlOverride(chainId: number): string | null {
  if (!isUniverseChainId(chainId)) {
    return null
  }

  if (chainId === UniverseChainId.Solana) {
    const solana = readReactAppRpcEnv('REACT_APP_SOLANA_RPC_URL')
    return solana || null
  }

  if (!isSupportedEvmChainIdForRpcUrl(chainId)) {
    return null
  }

  const envKey = REACT_APP_RPC_URL_BY_CHAIN[chainId]
  const perChain = readReactAppRpcEnv(envKey)
  if (perChain) {
    return perChain
  }

  if (chainId === UniverseChainId.Mainnet) {
    const generic = readReactAppRpcEnv('REACT_APP_RPC_URL')
    return generic || null
  }

  return null
}

function chainInfoToOrderedHttpUrls(info: UniverseChainInfo): string[] {
  const urls = info.rpcUrls
  const seen = new Set<string>()
  const out: string[] = []

  for (const type of ORDERED_RPC_TYPES) {
    const bucket = urls[type]
    if (!bucket?.http) {
      continue
    }
    for (const url of bucket.http) {
      if (url && !seen.has(url)) {
        seen.add(url)
        out.push(url)
      }
    }
  }

  return out
}

function getDirectOrderedJsonRpcHttpUrls(chainId: UniverseChainId): string[] {
  const info = getChainInfo(chainId)
  const seen = new Set<string>()
  const out: string[] = []

  const add = (url: string | null | undefined): void => {
    if (url && !seen.has(url)) {
      seen.add(url)
      out.push(url)
    }
  }

  if (chainId !== UniverseChainId.Solana) {
    add(getLocalAnvilForkRpcUrl(chainId))
  }
  add(getReactAppRpcUrlOverride(chainId))
  for (const url of chainInfoToOrderedHttpUrls(info)) {
    add(url)
  }

  if (out.length === 0) {
    return [getRpcProxyUrl(chainId)]
  }
  return out
}

export function getOrderedJsonRpcHttpUrls(
  chainId: number,
  preferBackendProxy: boolean = true,
): string[] {
  // Solana is SVM: never route through EVM `/api/rpc` (same sources as solana.ts).
  if (chainId === UniverseChainId.Solana) {
    return getDirectOrderedJsonRpcHttpUrls(UniverseChainId.Solana)
  }

  // Default to same-origin `/api/rpc` only when proxy mode is enabled.
  // In strict CSP environments, adding direct cross-origin RPC fallbacks causes browser-level connect-src blocks.
  // Opt-in fallback list remains available via REACT_APP_RPC_PROXY_APPEND_FALLBACKS=true.
  if (preferBackendProxy && isBackendRpcProxyEnabled()) {
    const proxyUrl = getRpcProxyUrl(chainId)
    if (!isUniverseChainId(chainId) || !shouldAppendDirectRpcFallbacksWhenProxyEnabled()) {
      // Avalanche / Optimism: `/api/rpc` depends on server outbound; when upstream fails (regional blocks,
      // auth errors on legacy public endpoints, stub env), allow a second hop via `REACT_APP_RPC_URL_*`.
      if (chainId === UniverseChainId.Avalanche || chainId === UniverseChainId.Optimism) {
        return getProxyUrlWithReactAppDirectFallback(chainId)
      }
      return [proxyUrl]
    }
    const info = getChainInfo(chainId)
    const seen = new Set<string>([proxyUrl])
    const out: string[] = [proxyUrl]
    for (const url of chainInfoToOrderedHttpUrls(info)) {
      if (url && !seen.has(url)) {
        seen.add(url)
        out.push(url)
      }
    }
    return out
  }

  if (!isUniverseChainId(chainId)) {
    return [getRpcProxyUrl(chainId)]
  }

  return getDirectOrderedJsonRpcHttpUrls(chainId)
}
