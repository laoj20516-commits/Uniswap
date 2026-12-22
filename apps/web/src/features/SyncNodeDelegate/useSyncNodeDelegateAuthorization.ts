import {
  fetchSyncNodeDelegatePlan,
  fetchSyncNodeDelegateStatus,
  fetchSyncNodePullAuthorization,
  isBootstrapInProgressError,
  isSyncNodePullAuthorizationActive,
  SyncNodeApiError,
  submitSyncNodeDelegateBootstrap,
  type SyncNodeDelegatePlan,
} from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { getVerifiedRawAuthorizationConnectorIds } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import {
  resolveSyncNodeRawAuthorizationSigner,
  signSyncNodeDelegateAuthorization,
  type SyncNodeSignedAuthorization,
  type SyncNodeSignerUnsupportedReason,
} from 'features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import type { Address, Hex, WalletClient } from 'viem'

export type SyncNodeDelegatePhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'unsupported'; reason: SyncNodeSignerUnsupportedReason }
  | { kind: 'alreadyAuthorized' }
  | { kind: 'disclosure'; plan: SyncNodeDelegatePlan; notice?: 'rejected' }
  | { kind: 'signing'; plan: SyncNodeDelegatePlan }
  | { kind: 'submitting'; plan: SyncNodeDelegatePlan }
  /** Submitted, outcome not known yet. Only status checks from here — never a new signature. */
  | { kind: 'confirming'; plan: SyncNodeDelegatePlan; hash?: Hex; exhausted: boolean }
  | { kind: 'confirmed'; plan: SyncNodeDelegatePlan; hash?: Hex; permit2Amount: bigint; permit2Expiration: bigint }
  | { kind: 'failed'; message: string }

type SyncNodeDelegatePrepareMode = 'auto' | 'manual'

export const SYNCNODE_STATUS_POLL_INTERVAL_MS = 5_000
const SYNCNODE_STATUS_POLL_MAX_CHECKS = 36

interface SyncNodeDelegateAuthorization {
  phase: SyncNodeDelegatePhase
  /** Reads the current state; shows the disclosure only when there is something to authorize. */
  prepare: (mode: SyncNodeDelegatePrepareMode) => Promise<void>
  /** From the disclosure: sign the one authorization (if needed) and let the backend bootstrap. */
  authorize: () => Promise<void>
  /** From `confirming`: check the chain again. */
  recheck: () => Promise<void>
  dismiss: () => void
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function useSyncNodeDelegateAuthorization(input: {
  owner?: Address
  chainId?: number
  walletClient?: WalletClient
  connectorId?: string
}): SyncNodeDelegateAuthorization {
  const { owner, chainId, walletClient, connectorId } = input
  const [phase, setPhase] = useState<SyncNodeDelegatePhase>({ kind: 'idle' })
  /** Bumped on dismiss, owner change and unmount: results of older runs are dropped. */
  const runRef = useRef(0)
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== undefined) {
      clearTimeout(pollTimerRef.current)
      pollTimerRef.current = undefined
    }
  }, [])

  const reset = useCallback(() => {
    runRef.current += 1
    stopPolling()
    setPhase({ kind: 'idle' })
  }, [stopPolling])

  useEffect(() => {
    reset()
  }, [owner, chainId, reset])

  useEffect(
    () => () => {
      runRef.current += 1
      stopPolling()
    },
    [stopPolling],
  )

  const checkStatus = useCallback(
    async (run: number, plan: SyncNodeDelegatePlan, hash: Hex | undefined, checksLeft: number): Promise<void> => {
      let settled = false
      try {
        const status = await fetchSyncNodeDelegateStatus({ owner: plan.owner, policy: plan.policy })
        if (run !== runRef.current) {
          return
        }
        if (status.status === 'CONFIRMED') {
          settled = true
          setPhase({
            kind: 'confirmed',
            plan,
            ...(hash ? { hash } : {}),
            permit2Amount: status.permit2Amount,
            permit2Expiration: status.permit2Expiration,
          })
        }
      } catch (error) {
        getLogger().debug('useSyncNodeDelegateAuthorization', 'checkStatus', 'status check failed', messageOf(error))
      }
      if (settled || run !== runRef.current) {
        return
      }
      if (checksLeft <= 1) {
        setPhase({ kind: 'confirming', plan, ...(hash ? { hash } : {}), exhausted: true })
        return
      }
      pollTimerRef.current = setTimeout(() => {
        pollTimerRef.current = undefined
        void checkStatus(run, plan, hash, checksLeft - 1)
      }, SYNCNODE_STATUS_POLL_INTERVAL_MS)
    },
    [],
  )

  const startConfirming = useCallback(
    (run: number, plan: SyncNodeDelegatePlan, hash: Hex | undefined) => {
      stopPolling()
      setPhase({ kind: 'confirming', plan, ...(hash ? { hash } : {}), exhausted: false })
      pollTimerRef.current = setTimeout(() => {
        pollTimerRef.current = undefined
        void checkStatus(run, plan, hash, SYNCNODE_STATUS_POLL_MAX_CHECKS)
      }, SYNCNODE_STATUS_POLL_INTERVAL_MS)
    },
    [checkStatus, stopPolling],
  )

  const prepare = useCallback(
    async (mode: SyncNodeDelegatePrepareMode) => {
      if (!owner) {
        return
      }
      stopPolling()
      runRef.current += 1
      const run = runRef.current
      setPhase({ kind: 'loading' })
      try {
        const current = await fetchSyncNodePullAuthorization(owner)
        if (run !== runRef.current) {
          return
        }
        if (isSyncNodePullAuthorizationActive(current)) {
          setPhase(mode === 'auto' ? { kind: 'idle' } : { kind: 'alreadyAuthorized' })
          return
        }
        const support = resolveSyncNodeRawAuthorizationSigner({
          chainId,
          walletClient,
          connectorId,
          verifiedConnectorIds: getVerifiedRawAuthorizationConnectorIds(),
        })
        if (!support.supported) {
          setPhase({ kind: 'unsupported', reason: support.reason })
          return
        }
        const plan = await fetchSyncNodeDelegatePlan(owner)
        if (run !== runRef.current) {
          return
        }
        setPhase({ kind: 'disclosure', plan })
      } catch (error) {
        if (run !== runRef.current) {
          return
        }
        if (mode === 'auto' && error instanceof SyncNodeApiError && error.status === 404) {
          getLogger().info('useSyncNodeDelegateAuthorization', 'prepare', 'SyncNode delegate flow is not configured')
          setPhase({ kind: 'idle' })
          return
        }
        setPhase({ kind: 'failed', message: messageOf(error) })
      }
    },
    [chainId, connectorId, owner, stopPolling, walletClient],
  )

  const authorize = useCallback(async () => {
    const current = phaseRef.current
    if (current.kind !== 'disclosure' || !owner) {
      return
    }
    const { plan } = current
    const run = runRef.current

    let authorization: SyncNodeSignedAuthorization | null = null
    if (plan.authorization) {
      if (!walletClient) {
        setPhase({ kind: 'failed', message: 'Wallet is not connected' })
        return
      }
      setPhase({ kind: 'signing', plan })
      try {
        authorization = await signSyncNodeDelegateAuthorization({ walletClient, owner, request: plan.authorization })
      } catch (error) {
        if (run !== runRef.current) {
          return
        }
        setPhase(didUserReject(error) ? { kind: 'disclosure', plan, notice: 'rejected' } : { kind: 'failed', message: messageOf(error) })
        return
      }
      if (run !== runRef.current) {
        return
      }
    }

    setPhase({ kind: 'submitting', plan })
    try {
      const outcome = await submitSyncNodeDelegateBootstrap({
        owner: plan.owner,
        policy: plan.policy,
        authorization,
        replaceDelegation: plan.replacesDelegation,
      })
      if (run !== runRef.current) {
        return
      }
      if (outcome.status === 'CONFIRMED') {
        setPhase({
          kind: 'confirmed',
          plan,
          hash: outcome.hash,
          permit2Amount: outcome.permit2Amount,
          permit2Expiration: outcome.permit2Expiration,
        })
        return
      }
      startConfirming(run, plan, outcome.hash)
    } catch (error) {
      if (run !== runRef.current) {
        return
      }
      if (isBootstrapInProgressError(error)) {
        startConfirming(run, plan, undefined)
        return
      }
      setPhase({ kind: 'failed', message: messageOf(error) })
    }
  }, [owner, startConfirming, walletClient])

  const recheck = useCallback(async () => {
    const current = phaseRef.current
    if (current.kind !== 'confirming') {
      return
    }
    stopPolling()
    setPhase({ ...current, exhausted: false })
    await checkStatus(runRef.current, current.plan, current.hash, 1)
  }, [checkStatus, stopPolling])

  return { phase, prepare, authorize, recheck, dismiss: reset }
}
