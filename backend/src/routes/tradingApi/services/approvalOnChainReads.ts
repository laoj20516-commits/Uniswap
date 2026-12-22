/**
 * On-chain reads for Trading API approval flows.
 * Aligns with @laotl5342/permit2-sdk, permit2.ts /status, and smart-order-router Tenderly simulation
 * (ERC20 → Permit2, then Permit2 → Universal Router).
 */

import { Contract } from '@ethersproject/contracts'
import { BigNumber } from '@ethersproject/bignumber'
import { JsonRpcProvider } from '@ethersproject/providers'
import { PERMIT2_INTERFACE } from '../../../utils/permit2Interface.js'
import { ERC20_APPROVAL_ABI } from '../../../constants/abis.js'
import { getLogger } from '../../../utils/logger.js'
import { getOrderedRpcUrls, isLocalRpcPreferred } from '../../../utils/rpcConfig.js'
import {
  destroyCachedProviderForUrl,
  getOrCreateCachedJsonRpcProvider,
  getRpcProviderByChainId,
  hasRpcProviderOverrideSet,
} from '../../../utils/rpc.js'
import { loadApprovalConfig } from '../config/approvalConfig.js'
import { withAnvilE2eLocalRpcGate } from '../../../utils/anvilE2eLocalRpcGate.js'
import {
  createTimeoutPromise,
  raceAgainstDeadline,
} from '../../../utils/rpcOperationTimeout.js'
import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
  type UniversalRouterVersion,
} from '../../../utils/permit2address.js'

export type RpcReadAttempt = {
  /** Lazily create / reuse shared cache — do not open all failover Connections up front. */
  getProvider: () => JsonRpcProvider
  label: string
  /** Present for cached failover URLs — destroy on failed attempt only (not on success). */
  rpcUrl?: string
}

/** Shared deadline helper (wall-clock enforced) — re-exported for approval unit tests. */
export { createTimeoutPromise }

/**
 * Cap failover attempts (routing-api `getEffectiveRpcFailoverMaxAttempts` parity).
 * Approval reads always try multiple URLs when configured; cap prevents unbounded latency.
 */
export function getEffectiveApprovalRpcFailoverMaxAttempts(providerCount: number): number {
  if (providerCount < 2) {
    return 1
  }
  const { rpcFailoverMaxAttempts } = loadApprovalConfig()
  const cap = Number.isFinite(rpcFailoverMaxAttempts) && rpcFailoverMaxAttempts >= 1 ? rpcFailoverMaxAttempts : 3
  return Math.min(Math.min(8, cap), providerCount)
}

/** Ordered RPC attempt descriptors (rpcConfig → QuickNode → fallbacks). Honors setRpcProviderOverride in tests. */
export function getRpcReadAttempts(chainId: number): RpcReadAttempt[] {
  if (hasRpcProviderOverrideSet(chainId)) {
    const overrideProvider = getRpcProviderByChainId(chainId, true)
    return overrideProvider
      ? [{ getProvider: () => overrideProvider, label: 'override' }]
      : []
  }

  // Reuse the shared JsonRpcProvider on local Anvil — avoids per-read connection churn on a single fork.
  if (isLocalRpcPreferred()) {
    const cachedProvider = getRpcProviderByChainId(chainId, true)
    if (cachedProvider) {
      return [{ getProvider: () => cachedProvider, label: 'local-cached' }]
    }
  }

  const urls = getOrderedRpcUrls(chainId)
  const maxAttempts = getEffectiveApprovalRpcFailoverMaxAttempts(urls.length)
  return urls.slice(0, maxAttempts).map((url, index) => ({
    // Same cache entry as quote for this URL — Connection budgets are enforced by
    // raceAgainstDeadline below, not a second JsonRpcProvider (shared globalAgent sockets
    // would stack Socket `error` listeners → MaxListenersExceededWarning).
    getProvider: () => getOrCreateCachedJsonRpcProvider(chainId, url),
    label: index === 0 ? 'primary' : `fallback-${index}`,
    rpcUrl: url,
  }))
}

export async function readWithRpcFallback<T>(
  chainId: number,
  timeoutMs: number,
  operation: (provider: JsonRpcProvider) => Promise<T>,
  logLabel: string,
  timeoutMessage: string
): Promise<T | null> {
  const attempts = getRpcReadAttempts(chainId)
  if (attempts.length === 0) {
    getLogger().debug(`${logLabel}: no RPC URLs for chainId ${chainId}`)
    return null
  }

  let lastError: unknown
  let sawTimeout = false

  for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex++) {
    const { getProvider, label, rpcUrl } = attempts[attemptIndex]
    const provider = getProvider()
    try {
      // Start the timeout only after holding the Anvil gate — otherwise the timer races the
      // queue wait and can reject with nobody awaiting → process unhandledRejection shutdown.
      const result = await withAnvilE2eLocalRpcGate(async () =>
        raceAgainstDeadline(operation(provider), timeoutMs, timeoutMessage),
      )
      if (label !== 'primary' && label !== 'override' && label !== 'local-cached') {
        getLogger().info(`${logLabel}: succeeded via RPC ${label} for chainId ${chainId}`, {
          metric: 'CHECK_APPROVAL_RPC_FAILOVER_SUCCESS',
          attempt: attemptIndex + 1,
        })
      }
      return result
    } catch (error) {
      lastError = error
      const canRetry = attemptIndex < attempts.length - 1
      if (error instanceof Error && error.message.includes('timeout')) {
        sawTimeout = true
        getLogger().warn(`${logLabel}: timeout on RPC ${label} for chainId ${chainId}`, {
          timeoutMs,
          metric: canRetry ? 'CHECK_APPROVAL_RPC_FAILOVER_RETRY' : 'CHECK_APPROVAL_RPC_FAILOVER_EXHAUSTED',
          attempt: attemptIndex + 1,
        })
      } else {
        getLogger().warn(`${logLabel}: RPC ${label} failed for chainId ${chainId}`, {
          error: error instanceof Error ? error.message : String(error),
          metric: canRetry ? 'CHECK_APPROVAL_RPC_FAILOVER_RETRY' : 'CHECK_APPROVAL_RPC_FAILOVER_EXHAUSTED',
          attempt: attemptIndex + 1,
        })
      }
      // Drop failed URL from shared cache so orphan eth_call / Socket listeners do not accumulate.
      if (rpcUrl) {
        destroyCachedProviderForUrl(chainId, rpcUrl)
      }
    }
  }

  if (sawTimeout && attempts.length > 0) {
    throw new Error(`${timeoutMessage} for chainId ${chainId} after ${attempts.length} RPC attempt(s)`)
  }

  getLogger().error(`${logLabel}: all RPC attempts failed`, {
    chainId,
    attemptCount: attempts.length,
    error: lastError instanceof Error ? lastError.message : String(lastError),
  })
  return null
}

export type Erc20ApprovalInputs = {
  decimals: number
  allowance: BigNumber
}

/**
 * Single failover round-trip for decimals + allowance (same provider, parallel eth_call).
 * Cuts approval read latency vs separate readWithRpcFallback loops.
 */
export async function readErc20ApprovalInputs(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string,
  chainId: number,
  timeoutMs: number,
): Promise<Erc20ApprovalInputs | null> {
  try {
    return await readWithRpcFallback(
      chainId,
      timeoutMs,
      async (provider) => {
        const tokenContract = new Contract(tokenAddress, ERC20_APPROVAL_ABI, provider)
        const [decimals, allowance] = await Promise.all([
          tokenContract.decimals(),
          tokenContract.allowance(ownerAddress, spenderAddress),
        ])
        return { decimals, allowance }
      },
      'readErc20ApprovalInputs',
      'Approval inputs read timeout',
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes('Approval inputs read timeout')) {
      throw error
    }
    return null
  }
}

export async function readErc20Allowance(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string,
  chainId: number,
  timeoutMs: number
): Promise<BigNumber | null> {
  try {
    return await readWithRpcFallback(
      chainId,
      timeoutMs,
      async (provider) => {
        const tokenContract = new Contract(tokenAddress, ERC20_APPROVAL_ABI, provider)
        return tokenContract.allowance(ownerAddress, spenderAddress)
      },
      'readErc20Allowance',
      'Allowance check timeout'
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes('Allowance check timeout')) {
      throw error
    }
    return null
  }
}

export async function readErc20Decimals(
  tokenAddress: string,
  chainId: number,
  timeoutMs: number
): Promise<number | null> {
  try {
    return await readWithRpcFallback(
      chainId,
      timeoutMs,
      async (provider) => {
        const tokenContract = new Contract(tokenAddress, ERC20_APPROVAL_ABI, provider)
        return tokenContract.decimals()
      },
      'readErc20Decimals',
      'Token decimals read timeout'
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes('timeout')) {
      throw error
    }
    return null
  }
}

export type Permit2AllowanceSnapshot = {
  amount: BigNumber
  expiration: BigNumber
  nonce: BigNumber
}

/**
 * Providers / ABI decoders may return ethers v5 `BigNumber`, native `bigint`, or numeric strings.
 * Downstream Permit2 checks use `.gte` / `.gt` — coerce at the read boundary so those never throw.
 */
export function coerceToEthersBigNumber(value: unknown): BigNumber {
  if (BigNumber.isBigNumber(value)) {
    return value
  }
  if (typeof value === 'bigint') {
    return BigNumber.from(value.toString())
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return BigNumber.from(Math.trunc(value))
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return BigNumber.from(value)
  }
  if (value != null && typeof (value as { toString?: () => string }).toString === 'function') {
    return BigNumber.from((value as { toString: () => string }).toString())
  }
  throw new TypeError(`Cannot coerce value to BigNumber: ${typeof value}`)
}

/**
 * Permit2 `allowance(owner, token, spender)` where spender is Universal Router (v2.0).
 * Same call shape as permit2.ts GET /status and SOR simulation-provider.
 */
export async function readPermit2Allowance(
  ownerAddress: string,
  tokenAddress: string,
  chainId: number,
  timeoutMs: number,
  universalRouterVersion: UniversalRouterVersion = '2.0',
): Promise<Permit2AllowanceSnapshot | null> {
  const spender = getPermit2AllowanceSpenderAddress(chainId, universalRouterVersion)
  return readPermit2AllowanceForSpender(ownerAddress, tokenAddress, spender, chainId, timeoutMs)
}

/**
 * Permit2 `allowance(owner, token, spender)` for an arbitrary spender
 * (Universal Router, V4 PositionManager, V3 NPM, …).
 */
export async function readPermit2AllowanceForSpender(
  ownerAddress: string,
  tokenAddress: string,
  spenderAddress: string,
  chainId: number,
  timeoutMs: number,
): Promise<Permit2AllowanceSnapshot | null> {
  const permit2ContractAddress = getPermit2Address(chainId)
  const spender = spenderAddress.toLowerCase()

  try {
    return await readWithRpcFallback(
      chainId,
      timeoutMs,
      async (provider) => {
        const contract = new Contract(permit2ContractAddress, PERMIT2_INTERFACE, provider)
        const [amount, expiration, nonce] = await contract.allowance(
          ownerAddress,
          tokenAddress,
          spender
        )
        return {
          amount: coerceToEthersBigNumber(amount),
          expiration: coerceToEthersBigNumber(expiration),
          nonce: coerceToEthersBigNumber(nonce),
        }
      },
      'readPermit2AllowanceForSpender',
      'Permit2 allowance read timeout'
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes('timeout')) {
      throw error
    }
    return null
  }
}
