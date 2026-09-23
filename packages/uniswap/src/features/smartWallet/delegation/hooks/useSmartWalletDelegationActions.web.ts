import { useDispatch } from 'react-redux'
import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  applyDelegationUpdates,
  fetchDelegationStateUpdates,
  type DelegationStateUpdate,
} from 'uniswap/src/features/smartWallet/delegation/applyCheckDelegationResponse'
import type { DelegationService } from 'uniswap/src/features/smartWallet/delegation/delegation'
import type { SmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes'
import {
  enableEip7702Delegation,
  revokeEip7702Delegation,
} from 'uniswap/src/features/smartWallet/eip7702/authorization'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { toTradingApiChainId } from 'uniswap/src/features/smartWallet/eip7702/tradingApiChainIds'
import { useEvent } from 'utilities/src/react/hooks'
import type { Address, Hash } from 'viem'
import { publicActions } from 'viem'
import { useWalletClient } from 'wagmi'

/** Poll interval after type-4 inclusion while waiting for `check_delegation` to observe code. */
const DELEGATION_CHECK_POLL_MS = 400
/** Enough for Anvil + backend eth_getCode path without hanging the enable CTA forever. */
const DELEGATION_CHECK_MAX_ATTEMPTS = 15
/** Cap public-client receipt wait; E2E may stub `/api/rpc` for synthetic hashes. */
const DELEGATION_RECEIPT_TIMEOUT_MS = 8_000

function updateAppliesToTradingChain(
  updates: DelegationStateUpdate[],
  tradingChainId: string | number,
): boolean {
  const want = String(tradingChainId)
  return updates.some((update) => String(update.chainId) === want)
}

function updateMatchesExpectedDelegation(
  updates: DelegationStateUpdate[],
  tradingChainId: string | number,
  expectDelegated: boolean,
): boolean {
  const want = String(tradingChainId)
  return updates.some((update) => {
    if (String(update.chainId) !== want) {
      return false
    }
    const isClear = 'clear' in update
    return expectDelegated ? !isClear : isClear
  })
}

export function useSmartWalletDelegationActions(
  _delegationService: DelegationService,
): SmartWalletDelegationActions {
  const dispatch = useDispatch()
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const { data: walletClient } = useWalletClient()

  const enableDelegation = useEvent(async ({ chainId }: { chainId: number }): Promise<Hash> => {
    if (!smartWalletEnabled) {
      throw new Error('Smart wallet feature is disabled')
    }
    if (!walletClient) {
      throw new Error('Wallet client is not available')
    }
    if (!isEip7702SupportedChainId(chainId)) {
      throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
    }
    return enableEip7702Delegation({
      walletClient,
      chainId,
      contractAddress: UNISWAP_DELEGATION_ADDRESS,
    })
  })

  const revokeDelegation = useEvent(async ({ chainId }: { chainId: number }): Promise<Hash> => {
    if (!smartWalletEnabled) {
      throw new Error('Smart wallet feature is disabled')
    }
    if (!walletClient) {
      throw new Error('Wallet client is not available')
    }
    if (!isEip7702SupportedChainId(chainId)) {
      throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
    }
    return revokeEip7702Delegation({ walletClient, chainId })
  })

  const refreshDelegation = useEvent(
    async ({
      address,
      chainId,
      waitForTxHash,
      expectDelegated,
    }: {
      address: Address
      chainId: number
      waitForTxHash?: Hash
      expectDelegated?: boolean
    }) => {
      if (waitForTxHash && walletClient) {
        // Official viem path: receipt is a public action (`eth_getTransactionReceipt`), not
        // Wallet EIP-1193. `extend(publicActions)` matches production / wagmi usage.
        const client = walletClient.extend(publicActions)
        try {
          await Promise.race([
            client.waitForTransactionReceipt({ hash: waitForTxHash }),
            new Promise<never>((_, reject) => {
              setTimeout(() => reject(new Error('delegation_receipt_timeout')), DELEGATION_RECEIPT_TIMEOUT_MS)
            }),
          ])
        } catch {
          // Fall through to check_delegation polling (authoritative for Redux).
        }
      }

      const tradingChainId = toTradingApiChainId(chainId)

      for (let attempt = 0; attempt < DELEGATION_CHECK_MAX_ATTEMPTS; attempt += 1) {
        const updates = await fetchDelegationStateUpdates(address, [tradingChainId])
        applyDelegationUpdates(dispatch, updates)
        const matched =
          expectDelegated === undefined
            ? updateAppliesToTradingChain(updates, tradingChainId)
            : updateMatchesExpectedDelegation(updates, tradingChainId, expectDelegated)
        if (matched) {
          return
        }
        if (attempt < DELEGATION_CHECK_MAX_ATTEMPTS - 1) {
          await new Promise((resolve) => setTimeout(resolve, DELEGATION_CHECK_POLL_MS))
        }
      }
    },
  )

  return {
    isEnabled: smartWalletEnabled,
    enableDelegation,
    revokeDelegation,
    refreshDelegation,
  }
}
