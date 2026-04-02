/**
 * 浏览器 JSON-RPC 地址解析。
 *
 * **默认：直连**上游 RPC（`REACT_APP_RPC_URL_${chainId}` / `REACT_APP_RPC_URL` + `chainInfo` 内有序公共端点），
 * 不再经过 `/api/rpc` 后端转发，便于本地 Anvil fork（如 `http://127.0.0.1:8545`）与减少一跳延迟。
 *
 * **可选后端代理**（隐藏部分 key、统一出口）：设置 `REACT_APP_RPC_USE_BACKEND_PROXY=true`，
 * 则仍只使用 `/api/rpc?chainId=...`，由后端 `rpcProxy` 转发（与 `backend/src/utils/rpcConfig.ts` 一致）。
 *
 * 开发：`setupProxy` 仍可转发 `/api/rpc` 到 backend；直连 URL 为绝对 https/http，由浏览器直接请求。
 */
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId, RPCType } from 'uniswap/src/features/chains/types'
import type { UniverseChainInfo } from 'uniswap/src/features/chains/types'

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

/** 与后端 getEnvOverrideRpcUrl 主网语义对齐：主网可同时有通用与 per-chain env。 */
function getReactAppRpcUrlOverride(chainId: number): string | null {
  const per = trimEnv(`REACT_APP_RPC_URL_${chainId}`)
  if (per) {
    return per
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
  const order: RPCType[] = [
    RPCType.Public,
    RPCType.PublicAlt,
    RPCType.Default,
    RPCType.Interface,
    RPCType.Fallback,
    RPCType.Private,
  ]
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of order) {
    const bucket = urls[t]
    if (!bucket?.http) {
      continue
    }
    for (const h of bucket.http) {
      if (h && !seen.has(h)) {
        seen.add(h)
        out.push(h)
      }
    }
  }
  return out
}

export function isBackendRpcProxyEnabled(): boolean {
  return process.env.REACT_APP_RPC_USE_BACKEND_PROXY === 'true'
}

/** 后端代理模式下的单端点路径（相对当前 origin）。 */
export function getRpcProxyUrl(chainId: number): string {
  return `/api/rpc?chainId=${chainId}`
}

/**
 * wagmi / ethers 使用的有序 JSON-RPC HTTP(S) URL 列表。
 * 默认直连；`REACT_APP_RPC_USE_BACKEND_PROXY=true` 时为单元素 `/api/rpc?...`。
 */
export function getOrderedJsonRpcHttpUrls(chainId: number): string[] {
  if (isBackendRpcProxyEnabled()) {
    return [getRpcProxyUrl(chainId)]
  }

  if (!isUniverseChainId(chainId)) {
    return [getRpcProxyUrl(chainId)]
  }

  const info = getChainInfo(chainId)
  const seen = new Set<string>()
  const out: string[] = []
  const add = (u: string | null | undefined) => {
    if (u && !seen.has(u)) {
      seen.add(u)
      out.push(u)
    }
  }

  add(getReactAppRpcUrlOverride(chainId))
  for (const u of chainInfoToOrderedHttpUrls(info)) {
    add(u)
  }

  if (out.length === 0) {
    return [getRpcProxyUrl(chainId)]
  }
  return out
}
