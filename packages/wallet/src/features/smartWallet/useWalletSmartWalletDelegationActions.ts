import { useMemo } from 'react'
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
import { createKeyringViemWalletClient } from 'wallet/src/features/smartWallet/createKeyringViemWalletClient'
import { useActiveSignerAccount } from 'wallet/src/features/wallet/hooks'

const DELEGATION_CHECK_POLL_MS = 400
const DELEGATION_CHECK_MAX_ATTEMPTS = 15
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

/** Mobile / extension: EIP-7702 enable & revoke via Keyring + type-0x4 transaction. */
export function useWalletSmartWalletDelegationActions(
  _delegationService: DelegationService,
): SmartWalletDelegationActions {
  const dispatch = useDispatch()
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const signerAccount = useActiveSignerAccount()

  const walletAddress = signerAccount?.address

  const enableDelegation = useEvent(async ({ chainId }: { chainId: number }): Promise<Hash> => {
    if (!smartWalletEnabled) {
      throw new Error('Smart wallet feature is disabled')
    }
    if (!walletAddress) {
      throw new Error('No signer account available')
    }
    if (!isEip7702SupportedChainId(chainId)) {
      throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
    }
    const walletClient = createKeyringViemWalletClient(walletAddress, chainId)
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
    if (!walletAddress) {
      throw new Error('No signer account available')
    }
    if (!isEip7702SupportedChainId(chainId)) {
      throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
    }
    const walletClient = createKeyringViemWalletClient(walletAddress, chainId)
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
      if (waitForTxHash && walletAddress) {
        // Official viem path: receipt via publicActions (not Wallet EIP-1193 `request`).
        const client = createKeyringViemWalletClient(walletAddress, chainId).extend(publicActions)
        try {
          await Promise.race([
            client.waitForTransactionReceipt({ hash: waitForTxHash }),
            new Promise<never>((_, reject) => {
              setTimeout(() => reject(new Error('delegation_receipt_timeout')), DELEGATION_RECEIPT_TIMEOUT_MS)
            }),
          ])
        } catch {
          // Fall through to check_delegation polling.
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

  return useMemo(
    () => ({
      isEnabled: smartWalletEnabled,
      enableDelegation,
      revokeDelegation,
      refreshDelegation,
    }),
    [smartWalletEnabled, enableDelegation, revokeDelegation, refreshDelegation],
  )
}
