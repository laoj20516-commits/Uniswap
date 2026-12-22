/**
 * Wallet Check Delegation Service
 *
 * Returns delegation status for smart contract wallets across chains.
 * All wallet×chain queries run in parallel for better performance.
 *
 * ## Delegation sources
 * 1. **Delegation Registry** (optional): If DELEGATION_REGISTRY_{chainId} is set, queries
 *    Gnosis-style delegation(delegator, id) for persistent delegation state.
 * 2. **eth_getCode** (fallback when no registry): Distinguishes EOA vs contract wallet;
 *    contracts don't use EIP-7702; EOAs cannot have persistent delegation state queried.
 * 3. **EIP-7702**: Delegation is transaction-scoped (no persistent on-chain state); we return
 *    latestDelegationAddress (Calibur) for clients to use when building 7702 auth.
 *
 * ## RPC failure contract
 * When eth_getCode / registry RPC fails or times out, the chain is **omitted** from
 * `delegationDetails` (not emitted as `isWalletDelegatedToUniswap: false`). Clients preserve
 * existing Redux state for omitted chains.
 */

import { Contract } from '@ethersproject/contracts'
import type {
  WalletCheckDelegationRequestBody,
  WalletCheckDelegationResponseBody,
  ChainDelegationMap,
  DelegationDetails,
} from '../../../types/tradingApi.js'
import { DELEGATION_REGISTRY_ABI } from '../../../constants/abis.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { getDelegationRegistryAddress, UNISWAP_DELEGATION_ID } from '../config/delegationConfig.js'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNISWAP_DELEGATION_ADDRESS,
  type Maybe,
} from '../../../constants/chainAddresses.js'
import { parseEip7702DelegateFromCode } from '../../../utils/eip7702Bytecode.js'
import { shouldProbeRpcInLocalAnvilExclusiveMode } from '../../../utils/localAnvilExclusiveRpc.js'
import { raceAgainstDeadline } from '../../../utils/rpcOperationTimeout.js'
import {
  destroyCachedProviderForUrl,
  getOrCreateCachedJsonRpcProvider,
  getRpcProviderByChainId,
  hasRpcProviderOverrideSet,
} from '../../../utils/rpc.js'
import { getOrderedRpcUrls } from '../../../utils/rpcConfig.js'
import { getLogger } from '../../../utils/logger.js'

export class CheckDelegationNotImplementedError extends Error {
  constructor(
    public readonly code: string = 'NOT_IMPLEMENTED',
    message: string = 'Wallet check delegation endpoint not implemented yet.'
  ) {
    super(message)
    this.name = 'CheckDelegationNotImplementedError'
  }
}

function normalizeAddress(addr: string): string {
  return addr.toLowerCase().startsWith('0x') ? addr.toLowerCase() : `0x${addr.toLowerCase()}`
}

function isZeroAddress(addr: Maybe<string>): boolean {
  if (!addr) {return true}
  return normalizeAddress(addr) === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
}

/**
 * Default per-chain eth_getCode / registry budget.
 *
 * Wallet connect fans out across all EIP-7702 chains in parallel, so wall-clock ≈ this value
 * when public RPCs hang (proxy TLS / rate limits). Keep under the HTTP slow-warn threshold (5s).
 * Unbounded JsonRpcProvider calls previously made check_delegation wait ~40s+ (Playwright diary);
 * a shared GraphQL 5s SLA still tripped Slow Request on every hung fan-out.
 */
export const CHECK_DELEGATION_RPC_TIMEOUT_DEFAULT_MS = 2_000

/**
 * Per-chain eth_getCode / registry budget.
 */
export function resolveCheckDelegationRpcTimeoutMs(): number {
  const fromEnv = Number.parseInt(process.env.CHECK_DELEGATION_RPC_TIMEOUT_MS ?? '', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
    const approval = Number.parseInt(process.env.APPROVAL_ALLOWANCE_CHECK_TIMEOUT ?? '', 10)
    if (Number.isFinite(approval) && approval > 0) {
      return approval
    }
  }
  return CHECK_DELEGATION_RPC_TIMEOUT_DEFAULT_MS
}

async function queryDelegationFromRegistry(
  chainId: number,
  walletAddress: string,
  timeoutMs: number,
): Promise<string | null> {
  const registryAddress = getDelegationRegistryAddress(chainId)
  if (!registryAddress) {return null}

  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {return null}

  try {
    const contract = new Contract(registryAddress, DELEGATION_REGISTRY_ABI, provider)
    const delegate = await raceAgainstDeadline(
      contract.delegation(walletAddress, UNISWAP_DELEGATION_ID),
      timeoutMs,
      `delegation registry chainId=${chainId} timed out after ${timeoutMs}ms`,
    )
    const delegateStr = typeof delegate === 'string' ? delegate : String(delegate ?? '')
    return isZeroAddress(delegateStr) ? null : delegateStr
  } catch {
    return null
  }
}

/**
 * Cap eth_getCode attempts so chainlist tails cannot burn the whole SLA.
 * Primary + EXTRA/public failover is enough to decide omit vs definitive result.
 */
const CHECK_DELEGATION_GET_CODE_MAX_URLS = 3

function remainingBudgetMs(deadlineAt: number): number {
  return Math.max(0, deadlineAt - performance.now())
}

/**
 * eth_getCode across ordered RPC URLs. All URLs failing → throw (caller omits chain = unavailable).
 * Provider override (unit tests) uses the injected provider only — no live fan-out.
 *
 * Failover URLs share one wall-clock budget (`timeoutMs`), not `timeoutMs × maxUrls`
 * (Playwright diary: Avalanche/Celo hung RPCs made check_delegation ~15–18s).
 */
async function getCodeWithOrderedRpcFailover(
  chainId: number,
  walletAddress: string,
  timeoutMs: number,
): Promise<string> {
  const deadlineAt = performance.now() + timeoutMs

  const tryGetCode = async (
    label: string,
    getCode: () => Promise<string>,
    onDeadline?: () => void,
  ): Promise<string> => {
    const remaining = remainingBudgetMs(deadlineAt)
    if (remaining <= 0) {
      throw new Error(`eth_getCode chainId=${chainId} (${label}) timed out after ${timeoutMs}ms`)
    }
    return raceAgainstDeadline(
      getCode(),
      remaining,
      `eth_getCode chainId=${chainId} (${label}) timed out after ${timeoutMs}ms`,
      onDeadline ? { onDeadline } : undefined,
    )
  }

  if (hasRpcProviderOverrideSet(chainId)) {
    const overrideProvider = getRpcProviderByChainId(chainId)
    if (!overrideProvider || typeof (overrideProvider as { getCode?: unknown }).getCode !== 'function') {
      throw new Error(`eth_getCode chainId=${chainId}: override provider missing getCode`)
    }
    return tryGetCode('override', () =>
      (overrideProvider as { getCode: (a: string) => Promise<string> }).getCode(walletAddress),
    )
  }

  const attemptUrls = getOrderedRpcUrls(chainId).slice(0, CHECK_DELEGATION_GET_CODE_MAX_URLS)
  if (attemptUrls.length === 0) {
    throw new Error(`eth_getCode chainId=${chainId}: no RPC URLs configured`)
  }

  let lastError: unknown
  for (const rpcUrl of attemptUrls) {
    const remaining = remainingBudgetMs(deadlineAt)
    if (remaining <= 0) {
      throw lastError instanceof Error
        ? lastError
        : new Error(`eth_getCode chainId=${chainId} timed out after ${timeoutMs}ms`)
    }
    try {
      // Match Connection timeout to remaining budget so hung proxy/TLS sockets do not outlive the race.
      const provider = getOrCreateCachedJsonRpcProvider(chainId, rpcUrl, {
        httpTimeoutMs: remaining,
      })
      let host = rpcUrl
      try {
        host = new URL(rpcUrl).hostname
      } catch {
        /* keep raw */
      }
      return await tryGetCode(host, () => provider.getCode(walletAddress), () => {
        destroyCachedProviderForUrl(chainId, rpcUrl)
      })
    } catch (err) {
      lastError = err
      destroyCachedProviderForUrl(chainId, rpcUrl)
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`eth_getCode chainId=${chainId} failed on all RPC URLs`)
}

async function getDelegationDetailsForWalletChain(
  walletAddress: string,
  chainId: number,
  timeoutMs: number,
): Promise<DelegationDetails | null> {
  // Exclusive Anvil: omit non-loopback chains (same contract as RPC unavailable).
  // Avoids waiting CHECK_DELEGATION_RPC_TIMEOUT_MS on every public EIP-7702 RPC.
  if (!shouldProbeRpcInLocalAnvilExclusiveMode(chainId)) {
    getLogger().debug(
      `walletCheckDelegation: omit chainId=${chainId} (exclusive Anvil; primary RPC is not loopback)`,
    )
    return null
  }

  // Registry + eth_getCode failover share one per-chain budget (not stacked SLA multiples).
  const chainDeadlineAt = performance.now() + timeoutMs
  const provider = getRpcProviderByChainId(chainId)
  let currentDelegationAddress: string | null = null

  // 1. Query delegation registry if configured
  const registryBudget = remainingBudgetMs(chainDeadlineAt)
  if (registryBudget > 0) {
    const registryDelegate = await queryDelegationFromRegistry(chainId, walletAddress, registryBudget)
    if (registryDelegate) {
      currentDelegationAddress = registryDelegate
    }
  }

  // 2. eth_getCode: parse EIP-7702 designator for EOA delegation; contract wallets skip 7702.
  //    Ordered URL failover; omit the chain only when every attempt fails (unavailable).
  if (!currentDelegationAddress && provider) {
    const getCodeBudget = remainingBudgetMs(chainDeadlineAt)
    if (getCodeBudget <= 0) {
      getLogger().debug(
        `walletCheckDelegation: omit chainId=${chainId} after RPC failure: eth_getCode chainId=${chainId} timed out after ${timeoutMs}ms`,
      )
      return null
    }
    try {
      const code = await getCodeWithOrderedRpcFailover(chainId, walletAddress, getCodeBudget)
      const delegate = parseEip7702DelegateFromCode(code)
      if (delegate) {
        currentDelegationAddress = delegate
      } else {
        const hasCode = code && code !== '0x' && code !== '0x0' && code.length > 2
        if (hasCode) {
          return {
            isWalletDelegatedToUniswap: false,
            currentDelegationAddress: null,
            latestDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
          }
        }
      }
    } catch (err) {
      getLogger().debug(
        `walletCheckDelegation: omit chainId=${chainId} after RPC failure: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
      return null
    }
  }

  if (!provider && !currentDelegationAddress) {
    return null
  }

  const isWalletDelegatedToUniswap =
    currentDelegationAddress != null &&
    normalizeAddress(currentDelegationAddress) === normalizeAddress(UNISWAP_DELEGATION_ADDRESS)

  return {
    isWalletDelegatedToUniswap,
    currentDelegationAddress: currentDelegationAddress
      ? normalizeAddress(currentDelegationAddress)
      : null,
    latestDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
  }
}

export async function walletCheckDelegationService(
  request: WalletCheckDelegationRequestBody
): Promise<WalletCheckDelegationResponseBody> {
  const walletAddresses = request.walletAddresses ?? []
  const chainIds = request.chainIds ?? []

  if (chainIds.length === 0) {
    return {
      requestId: generateRequestId(),
      delegationDetails: {},
    }
  }

  // 无 RPC 的链在 getDelegationDetailsForWalletChain 中 omit，不因混合链整请求 501
  const uniqueChainIds = [...new Set(chainIds.map((c) => (typeof c === 'string' ? parseInt(c, 10) : c)))].filter(
    (id) => !isNaN(id)
  )
  if (uniqueChainIds.length === 0) {
    return {
      requestId: generateRequestId(),
      delegationDetails: {},
    }
  }

  const rpcTimeoutMs = resolveCheckDelegationRpcTimeoutMs()
  const delegationDetails: Record<string, ChainDelegationMap> = {}

  // Parallelize all wallet×chain queries for better performance
  const tasks: Array<{ wallet: string; chainIdKey: string; chainIdNum: number }> = []
  for (const wallet of walletAddresses) {
    for (const chainId of chainIds) {
      const chainIdNum = typeof chainId === 'string' ? parseInt(chainId, 10) : chainId
      if (!isNaN(chainIdNum)) {
        tasks.push({ wallet, chainIdKey: String(chainId), chainIdNum })
      }
    }
  }

  const results = await Promise.all(
    tasks.map(async ({ wallet, chainIdKey, chainIdNum }) => {
      try {
        const details = await getDelegationDetailsForWalletChain(wallet, chainIdNum, rpcTimeoutMs)
        return { wallet, chainIdKey, details }
      } catch {
        return { wallet, chainIdKey, details: null }
      }
    })
  )

  for (const wallet of walletAddresses) {
    const key = normalizeAddress(wallet)
    const chainMap: ChainDelegationMap = {}
    for (const chainId of chainIds) {
      const chainIdNum = typeof chainId === 'string' ? parseInt(chainId, 10) : chainId
      if (isNaN(chainIdNum)) {
        continue
      }
      const r = results.find(
        (x) => normalizeAddress(x.wallet) === key && x.chainIdKey === String(chainId)
      )
      // Omit unavailable chains (RPC timeout / failure) — do not emit definitive "not delegated".
      if (r?.details) {
        chainMap[String(chainId)] = r.details
      }
    }
    delegationDetails[key] = chainMap
  }

  return {
    requestId: generateRequestId(),
    delegationDetails,
  }
}
