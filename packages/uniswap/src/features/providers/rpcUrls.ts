import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId, RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import type { UniverseChainInfo } from 'uniswap/src/features/chains/types'

const ORDERED_RPC_TYPES: RPCType[] = [
  RPCType.Interface,
  RPCType.Default,
  RPCType.PublicAlt,
  RPCType.Public,
  RPCType.Fallback,
  RPCType.Private,
]

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

function shouldAppendDirectRpcFallbacksWhenProxyEnabled(): boolean {
  return trimEnv('REACT_APP_RPC_PROXY_APPEND_FALLBACKS') === 'true'
}

export function isBackendRpcProxyEnabled(): boolean {
  return trimEnv('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true'
}

export function getRpcProxyUrl(chainId: number): string {
  return `/api/rpc?chainId=${chainId}`
}

function getLocalAnvilForkRpcUrl(chainId: number): string | null {
  if (trimEnv('REACT_APP_LOCAL_ANVIL_FORK') !== 'true') {
    return null
  }
  const perChain = trimEnv(`REACT_APP_LOCAL_ANVIL_RPC_${chainId}`)
  if (perChain) {
    return perChain
  }
  if (chainId === 1) {
    return 'http://127.0.0.1:8545'
  }
  if (chainId === 8453) {
    return 'http://127.0.0.1:8546'
  }
  return null
}

function getReactAppRpcUrlOverride(chainId: number): string | null {
  const perChain = trimEnv(`REACT_APP_RPC_URL_${chainId}`)
  if (perChain) {
    return perChain
  }
  if (chainId === 1) {
    const generic = trimEnv('REACT_APP_RPC_URL')
    if (generic) {
      return generic
    }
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

export function getOrderedJsonRpcHttpUrls(chainId: number, preferBackendProxy: boolean = true): string[] {
  // Default to same-origin `/api/rpc` only when proxy mode is enabled.
  // In strict CSP environments, adding direct cross-origin RPC fallbacks causes browser-level connect-src blocks.
  // Opt-in fallback list remains available via REACT_APP_RPC_PROXY_APPEND_FALLBACKS=true.
  if (preferBackendProxy && isBackendRpcProxyEnabled()) {
    const proxyUrl = getRpcProxyUrl(chainId)
    if (!isUniverseChainId(chainId) || !shouldAppendDirectRpcFallbacksWhenProxyEnabled()) {
      // Avalanche (43114): `/api/rpc` depends on server outbound to QuickNode / api.avax.network / Infura.
      // When that path fails (regional blocks, stub env, upstream timeouts), allow a second hop: browser →
      // `REACT_APP_RPC_URL_43114` (same CRA-injected URL used in non-proxy Interface mode). viem `fallback`
      // tries `/api/rpc` first, then this URL.
      if (chainId === UniverseChainId.Avalanche) {
        const direct = getReactAppRpcUrlOverride(UniverseChainId.Avalanche)
        if (direct && direct !== proxyUrl) {
          return [proxyUrl, direct]
        }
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

  const info = getChainInfo(chainId)
  const seen = new Set<string>()
  const out: string[] = []

  const add = (url: string | null | undefined): void => {
    if (url && !seen.has(url)) {
      seen.add(url)
      out.push(url)
    }
  }

  add(getLocalAnvilForkRpcUrl(chainId))
  add(getReactAppRpcUrlOverride(chainId))
  for (const url of chainInfoToOrderedHttpUrls(info)) {
    add(url)
  }

  if (out.length === 0) {
    return [getRpcProxyUrl(chainId)]
  }
  return out
}
