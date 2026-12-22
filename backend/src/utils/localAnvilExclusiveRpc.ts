/**
 * Exclusive Anvil E2E (`REACT_APP_LOCAL_ANVIL_FORK` + `RPC_LOCAL_NODE_EXCLUSIVE`):
 * only probe chains whose primary RPC is loopback for wallet fan-out / delegation.
 * Contract reads (`eth_getCode` / `eth_call`) still go to remotes so production Permit2
 * (and other singletons) stay readable on every UI EVM chain without a local fork.
 */

import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'
import { getOrderedRpcUrls } from './rpcConfig.js'

export function isLoopbackRpcUrl(rpcUrl: string): boolean {
  try {
    const host = new URL(rpcUrl).hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '::1'
  } catch {
    return false
  }
}

/**
 * When not in exclusive Anvil mode, always probe.
 * In exclusive mode, probe only if getOrderedRpcUrls(chainId)[0] is loopback.
 */
export function shouldProbeRpcInLocalAnvilExclusiveMode(chainId: number): boolean {
  if (!isLocalAnvilForkExclusiveQuoteMode()) {
    return true
  }
  const primary = getOrderedRpcUrls(chainId)[0]
  return primary != null && isLoopbackRpcUrl(primary)
}

/**
 * Synthetic JSON-RPC result for exclusive Anvil when the chain has no loopback fork
 * (e.g. Avalanche when only mainnet+Base Anvil are pinned).
 *
 * Stub **wallet fan-out** only (`eth_getBalance` / `eth_getTransactionCount`) so portfolio /
 * check_delegation storms do not burn remote timeouts. Do **not** stub `eth_getCode` /
 * `eth_call`: production Permit2 (and other singletons) must be readable on every UI EVM
 * chain via real remotes — synthesizing `0x` caused AbiDecodingZeroDataError on Avalanche
 * Permit2.allowance (same address as mainnet except zkSync).
 *
 * Return `null` for unhandled methods so rpcProxy falls through to ordered remotes.
 */
export function buildExclusiveUnprobedChainJsonRpcResult(
  method: string,
  chainId: number,
): string | null {
  switch (method) {
    case 'eth_getBalance':
    case 'eth_getTransactionCount':
      return '0x0'
    case 'eth_chainId':
      return `0x${Number(chainId).toString(16)}`
    case 'net_version':
      return String(chainId)
    default:
      return null
  }
}
