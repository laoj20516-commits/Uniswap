import { submitSyncNodeDelegateRevoke } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { useCallback, useEffect, useRef, useState } from 'react'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import { getAddress, type Address, type Hex, type WalletClient } from 'viem'

const SYNCNODE_REVOKE_DEADLINE_SECONDS = 600n

const REVOKE_TYPES = {
  Revoke: [
    { name: 'token', type: 'address' },
    { name: 'spender', type: 'address' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const

/** `Bounded7702Delegate.revokeDigest`: the verifying contract is the owner's own delegated address. */
export function syncNodeDelegateRevokeTypedData(args: {
  owner: Address
  token: Address
  spender: Address
  chainId: number
  deadline: bigint
}) {
  return {
    domain: { name: 'Bounded7702Delegate', version: '1', chainId: args.chainId, verifyingContract: getAddress(args.owner) },
    types: REVOKE_TYPES,
    primaryType: 'Revoke' as const,
    message: { token: getAddress(args.token), spender: getAddress(args.spender), deadline: args.deadline },
  }
}

type SyncNodeRevokeState =
  | { kind: 'idle' }
  | { kind: 'signing' }
  | { kind: 'submitting' }
  | { kind: 'revoked'; hash?: Hex }
  | { kind: 'pending'; hash?: Hex }
  | { kind: 'failed'; message: string }

/** Signs `Revoke(token, spender, deadline)` and has the backend relay `ownerRevoke` (owner pays no gas). */
export function useSyncNodeDelegateRevoke(input: {
  owner?: Address
  chainId?: number
  walletClient?: WalletClient
}): { state: SyncNodeRevokeState; revoke: (target: { token: Address; spender: Address }) => Promise<void> } {
  const { owner, chainId, walletClient } = input
  const [state, setState] = useState<SyncNodeRevokeState>({ kind: 'idle' })
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const update = useCallback((next: SyncNodeRevokeState) => {
    if (mountedRef.current) {
      setState(next)
    }
  }, [])

  const revoke = useCallback(
    async (target: { token: Address; spender: Address }) => {
      if (!owner || chainId === undefined || !walletClient?.account) {
        update({ kind: 'failed', message: 'Wallet is not connected' })
        return
      }
      const deadline = BigInt(Math.floor(Date.now() / 1000)) + SYNCNODE_REVOKE_DEADLINE_SECONDS
      update({ kind: 'signing' })
      let signature: Hex
      try {
        signature = await walletClient.signTypedData({
          account: walletClient.account,
          ...syncNodeDelegateRevokeTypedData({ owner, chainId, deadline, ...target }),
        })
      } catch (error) {
        update(
          didUserReject(error)
            ? { kind: 'idle' }
            : { kind: 'failed', message: error instanceof Error ? error.message : String(error) },
        )
        return
      }
      update({ kind: 'submitting' })
      try {
        const outcome = await submitSyncNodeDelegateRevoke({ owner, deadline, signature })
        if (outcome.status === 'UNKNOWN') {
          update({ kind: 'pending', ...(outcome.hash ? { hash: outcome.hash } : {}) })
        } else {
          update({ kind: 'revoked', ...(outcome.status === 'CONFIRMED' ? { hash: outcome.hash } : {}) })
        }
      } catch (error) {
        update({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
      }
    },
    [chainId, owner, update, walletClient],
  )

  return { state, revoke }
}
