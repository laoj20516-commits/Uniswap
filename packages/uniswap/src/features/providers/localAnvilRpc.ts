/**
 * 本地 Anvil fork 开关与 URL（与 backend `rpcConfig.getLocalAnvilForkRpcUrl` 对齐）。
 * 独立模块，供 `rpcUrls` / `chainInfo` 共用，避免循环依赖。
 */

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

export function isLocalAnvilForkEnabled(): boolean {
  return trimEnv('REACT_APP_LOCAL_ANVIL_FORK') === 'true'
}

/**
 * Per-chain Anvil URL when `REACT_APP_LOCAL_ANVIL_FORK=true`.
 * Mainnet defaults to `:8545`. Base (`8453`) requires explicit
 * `REACT_APP_LOCAL_ANVIL_RPC_8453` (Playwright mainnet-only stacks do not start `:8546`).
 */
export function getLocalAnvilForkRpcUrl(chainId: number): string | null {
  if (!isLocalAnvilForkEnabled()) {
    return null
  }
  const perChain = trimEnv(`REACT_APP_LOCAL_ANVIL_RPC_${chainId}`)
  if (perChain) {
    return perChain
  }
  if (chainId === 1) {
    return 'http://127.0.0.1:8545'
  }
  return null
}
