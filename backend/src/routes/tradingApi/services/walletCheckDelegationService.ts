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
 */

import { Contract } from '@ethersproject/contracts'
import type {
  WalletCheckDelegationRequestBody,
  WalletCheckDelegationResponseBody,
  ChainDelegationMap,
  DelegationDetails,
} from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { getDelegationRegistryAddress, UNISWAP_DELEGATION_ID } from '../config/delegationConfig.js'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNISWAP_DELEGATION_ADDRESS,
  type Maybe,
} from '../../../constants/chainAddresses.js'
import { DELEGATION_REGISTRY_ABI } from '../../../constants/abis.js'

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

async function queryDelegationFromRegistry(
  chainId: number,
  walletAddress: string
): Promise<string | null> {
  const registryAddress = getDelegationRegistryAddress(chainId)
  if (!registryAddress) {return null}

  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {return null}

  try {
    const contract = new Contract(registryAddress, DELEGATION_REGISTRY_ABI, provider)
    const delegate = await contract.delegation(walletAddress, UNISWAP_DELEGATION_ID)
    const delegateStr = typeof delegate === 'string' ? delegate : String(delegate ?? '')
    return isZeroAddress(delegateStr) ? null : delegateStr
  } catch {
    return null
  }
}

async function getDelegationDetailsForWalletChain(
  walletAddress: string,
  chainId: number
): Promise<DelegationDetails> {
  const provider = getRpcProviderByChainId(chainId)
  let currentDelegationAddress: string | null = null

  // 1. Query delegation registry if configured
  const registryDelegate = await queryDelegationFromRegistry(chainId, walletAddress)
  if (registryDelegate) {
    currentDelegationAddress = registryDelegate
  }

  // 2. eth_getCode: For EOAs, code is 0x. Contract wallets have code (7702 doesn't apply to them).
  //    We don't override registry result; registry takes precedence.
  if (!currentDelegationAddress && provider) {
    try {
      const code = await provider.getCode(walletAddress)
      const hasCode = code && code !== '0x' && code !== '0x0' && code.length > 2
      // Contract wallets: no 7702 delegation; keep currentDelegationAddress null
      if (hasCode) {
        // It's a contract - 7702 delegation is for EOAs; return default
        return {
          isWalletDelegatedToUniswap: false,
          currentDelegationAddress: null,
          latestDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
        }
      }
    } catch {
      // RPC failure - fall through to default
    }
  }

  const isWalletDelegatedToUniswap =
    currentDelegationAddress != null &&
    normalizeAddress(currentDelegationAddress) === normalizeAddress(UNISWAP_DELEGATION_ADDRESS)

  return {
    isWalletDelegatedToUniswap,
    currentDelegationAddress,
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

  // 任一请求链无 RPC 时视为未实现，返回 501
  const uniqueChainIds = [...new Set(chainIds.map((c) => (typeof c === 'string' ? parseInt(c, 10) : c)))].filter(
    (id) => !isNaN(id)
  )
  for (const chainId of uniqueChainIds) {
    if (!getRpcProviderByChainId(chainId)) {
      throw new CheckDelegationNotImplementedError(
        'CHAIN_NOT_SUPPORTED',
        `check_delegation not available for chainId ${chainId}: no RPC configured.`
      )
    }
  }

  const defaultDetails: DelegationDetails = {
    isWalletDelegatedToUniswap: false,
    currentDelegationAddress: null,
    latestDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
  }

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
        const details = await getDelegationDetailsForWalletChain(wallet, chainIdNum)
        return { wallet, chainIdKey, details }
      } catch {
        return { wallet, chainIdKey, details: { ...defaultDetails } }
      }
    })
  )

  for (const wallet of walletAddresses) {
    const key = normalizeAddress(wallet)
    const chainMap: ChainDelegationMap = {}
    for (const chainId of chainIds) {
      const chainIdNum = typeof chainId === 'string' ? parseInt(chainId, 10) : chainId
      if (isNaN(chainIdNum)) {
        chainMap[String(chainId)] = { ...defaultDetails }
      } else {
        const r = results.find(
          (x) => normalizeAddress(x.wallet) === key && x.chainIdKey === String(chainId)
        )
        chainMap[String(chainId)] = r?.details ?? { ...defaultDetails }
      }
    }
    delegationDetails[key] = chainMap
  }

  return {
    requestId: generateRequestId(),
    delegationDetails,
  }
}
