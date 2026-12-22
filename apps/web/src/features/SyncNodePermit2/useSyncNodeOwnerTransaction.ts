import { getPermit2Address } from 'constants/permit2'
import { useCallback, useEffect, useRef, useState } from 'react'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import {
  encodeFunctionData,
  erc20Abi,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem'

const OWNER_TX_RECEIPT_TIMEOUT_MS = 120_000

const PERMIT2_LOCKDOWN_ABI = [
  {
    type: 'function',
    name: 'lockdown',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'approvals',
        type: 'tuple[]',
        components: [
          { name: 'token', type: 'address' },
          { name: 'spender', type: 'address' },
        ],
      },
    ],
    outputs: [],
  },
] as const

const BOUNDED_SPENDER_SET_TOKEN_DISABLED_ABI = [
  {
    type: 'function',
    name: 'setTokenDisabled',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'disabled', type: 'bool' },
    ],
    outputs: [],
  },
] as const

type SyncNodeOwnerCall = { to: Address; data: Hex }

/** `Permit2.lockdown([{token, spender}])`: zeroes the owner's Permit2 allowance for that spender. */
export function syncNodePermit2LockdownCall(input: { chainId: number; token: Address; spender: Address }): SyncNodeOwnerCall {
  return {
    to: getPermit2Address(input.chainId),
    data: encodeFunctionData({
      abi: PERMIT2_LOCKDOWN_ABI,
      functionName: 'lockdown',
      args: [[{ token: getAddress(input.token), spender: getAddress(input.spender) }]],
    }),
  }
}

/**
 * `token.approve(spender, 0)`: zeroes the ERC-20 allowance an EIP-2612 authorization pulls with.
 * Only the spender's allowance; the owner's Permit2 approvals are untouched.
 */
export function syncNodeErc20RevokeCall(input: { token: Address; spender: Address }): SyncNodeOwnerCall {
  return {
    to: getAddress(input.token),
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [getAddress(input.spender), 0n] }),
  }
}

/**
 * `BoundedSpender.setTokenDisabled(token, true)` from the owner: every later `pull` for (owner, token)
 * reverts, including after an old PermitSingle is activated again. Only the owner can lift it.
 */
export function syncNodeStopTransfersCall(input: { token: Address; spender: Address }): SyncNodeOwnerCall {
  return {
    to: getAddress(input.spender),
    data: encodeFunctionData({
      abi: BOUNDED_SPENDER_SET_TOKEN_DISABLED_ABI,
      functionName: 'setTokenDisabled',
      args: [getAddress(input.token), true],
    }),
  }
}

type SyncNodeOwnerTransactionState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'confirming'; hash: Hex }
  | { kind: 'confirmed'; hash: Hex }
  /** Sent but not mined in time: only a later refresh settles it; never send again from here. */
  | { kind: 'pending'; hash: Hex }
  | { kind: 'failed'; message: string }

/** One owner-paid control transaction (stop transfers, Permit2 lockdown, approve 0) sent from the connected wallet. */
export function useSyncNodeOwnerTransaction(input: {
  owner?: Address
  chainId?: number
  walletClient?: WalletClient
  publicClient?: PublicClient
}): { state: SyncNodeOwnerTransactionState; send: (call: SyncNodeOwnerCall) => Promise<void> } {
  const { owner, chainId, walletClient, publicClient } = input
  const [state, setState] = useState<SyncNodeOwnerTransactionState>({ kind: 'idle' })
  const mountedRef = useRef(true)
  const runningRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const update = useCallback((next: SyncNodeOwnerTransactionState) => {
    if (mountedRef.current) {
      setState(next)
    }
  }, [])

  const send = useCallback(
    async (call: SyncNodeOwnerCall) => {
      if (runningRef.current) {
        return
      }
      if (!owner || chainId === undefined || !walletClient || !publicClient) {
        update({ kind: 'failed', message: 'Wallet is not connected' })
        return
      }
      runningRef.current = true
      try {
        update({ kind: 'sending' })
        let hash: Hex
        try {
          hash = await walletClient.sendTransaction({ account: owner, chain: walletClient.chain, ...call, value: 0n })
        } catch (error) {
          update(
            didUserReject(error)
              ? { kind: 'idle' }
              : { kind: 'failed', message: error instanceof Error ? error.message : String(error) },
          )
          return
        }
        update({ kind: 'confirming', hash })
        try {
          const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: OWNER_TX_RECEIPT_TIMEOUT_MS })
          update(
            receipt.status === 'success'
              ? { kind: 'confirmed', hash }
              : { kind: 'failed', message: `Transaction ${hash} reverted` },
          )
        } catch {
          update({ kind: 'pending', hash })
        }
      } finally {
        runningRef.current = false
      }
    },
    [chainId, owner, publicClient, update, walletClient],
  )

  return { state, send }
}
