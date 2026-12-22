import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import {
  Level3DirectApiError,
  planLevel3Direct,
  prepareLevel3Direct,
  statusLevel3Direct,
  submitLevel3Direct,
  type Level3DirectBinding,
  type Level3DirectPlan,
  type Level3DirectRecord,
  type Level3DirectState,
} from 'features/SyncNodeLevel3/direct/level3DirectApi'
import { LEVEL3_DIRECT_CHAIN_ID } from 'features/SyncNodeLevel3/direct/level3DirectEnv'
import {
  Level3DirectCheckError,
  assertLevel3DirectPlan,
  level3DirectTypedDataToSign,
} from 'features/SyncNodeLevel3/direct/level3DirectPlanCheck'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import type { Address, Hex } from 'viem'

export const LEVEL3_DIRECT_POLL_MS = 4_000
const LEVEL3_DIRECT_POLL_ATTEMPTS = 45

/** States in which nothing was relayed yet: the controller may still review and sign. */
const SIGNABLE_STATES: readonly Level3DirectState[] = [
  'ISSUED',
  'RESERVED',
  'SPONSORED',
  'REJECTED',
]

export type Level3DirectFailure =
  | { reason: 'wrongChain' }
  | { reason: 'check'; detail: string }
  | { reason: 'server'; requestId?: string }

export type Level3DirectPhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'review'; plan: Level3DirectPlan; notice?: 'signatureRejected' }
  | { kind: 'preparing'; plan: Level3DirectPlan }
  | { kind: 'signing'; plan: Level3DirectPlan }
  | { kind: 'submitting'; plan: Level3DirectPlan }
  | { kind: 'confirming'; plan: Level3DirectPlan; txHash?: Hex; exhausted: boolean }
  | { kind: 'confirmed'; plan: Level3DirectPlan; txHash?: Hex }
  | { kind: 'reverted'; plan: Level3DirectPlan; txHash?: Hex }
  | { kind: 'expired'; plan: Level3DirectPlan }
  | { kind: 'failed'; failure: Level3DirectFailure }

/** Steps the wallet cannot leave half-way without losing track of a possibly relayed operation. */
export function isLevel3DirectBlocking(phase: Level3DirectPhase): boolean {
  return (
    phase.kind === 'loading' ||
    phase.kind === 'preparing' ||
    phase.kind === 'signing' ||
    phase.kind === 'submitting'
  )
}

function binding(plan: Level3DirectPlan): Level3DirectBinding {
  return {
    controller: plan.controller,
    chainId: plan.chainId,
    planId: plan.planId,
    planHash: plan.planHash,
  }
}

function phaseOf(record: Level3DirectRecord): Level3DirectPhase {
  const { plan, state, txHash } = record
  if (SIGNABLE_STATES.includes(state)) {
    return { kind: 'review', plan }
  }
  switch (state) {
    case 'CONFIRMED':
      return { kind: 'confirmed', plan, ...(txHash ? { txHash } : {}) }
    case 'REVERTED':
      return { kind: 'reverted', plan, ...(txHash ? { txHash } : {}) }
    case 'EXPIRED':
      return { kind: 'expired', plan }
    default:
      return { kind: 'confirming', plan, exhausted: false, ...(txHash ? { txHash } : {}) }
  }
}

function failureOf(error: unknown): Level3DirectFailure {
  if (error instanceof Level3DirectCheckError) {
    return { reason: 'check', detail: error.reason }
  }
  if (error instanceof Level3DirectApiError && error.requestId) {
    return { reason: 'server', requestId: error.requestId }
  }
  return { reason: 'server' }
}

/**
 * Level 3 Direct4337 flow: issue → check in the page → prepare (sponsored) → one controller signature
 * → submit once → poll until a terminal state. Account or chain changes and unmount stop every pending
 * step; an UNKNOWN submit is only ever polled, never re-signed.
 */
export function useLevel3DirectAuthorization(): {
  phase: Level3DirectPhase
  start: () => void
  approve: () => void
  recheck: () => void
  reset: () => void
} {
  const { owner, chainId, walletClient } = useSyncNodeConnectedWallet()
  const [phase, setPhase] = useState<Level3DirectPhase>({ kind: 'idle' })
  const run = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const walletRef = useRef({ owner, chainId, walletClient })
  walletRef.current = { owner, chainId, walletClient }

  const stop = useCallback(() => {
    run.current += 1
    if (timer.current !== undefined) {
      clearTimeout(timer.current)
      timer.current = undefined
    }
  }, [])

  useEffect(() => {
    stop()
    setPhase({ kind: 'idle' })
  }, [owner, chainId, stop])
  useEffect(() => stop, [stop])

  const poll = useCallback((id: number, plan: Level3DirectPlan, attempt: number) => {
    timer.current = setTimeout(() => {
      timer.current = undefined
      statusLevel3Direct(binding(plan))
        .then((record) => {
          if (id !== run.current) {
            return
          }
          const next = phaseOf(record)
          if (next.kind !== 'confirming') {
            setPhase(next)
            return
          }
          if (attempt + 1 >= LEVEL3_DIRECT_POLL_ATTEMPTS) {
            setPhase({ ...next, exhausted: true })
            return
          }
          setPhase(next)
          poll(id, plan, attempt + 1)
        })
        .catch((error: unknown) => {
          if (id !== run.current) {
            return
          }
          getLogger().warn('useLevel3DirectAuthorization', 'poll', 'status read failed', { error })
          if (attempt + 1 >= LEVEL3_DIRECT_POLL_ATTEMPTS) {
            setPhase({ kind: 'confirming', plan, exhausted: true })
            return
          }
          poll(id, plan, attempt + 1)
        })
    }, LEVEL3_DIRECT_POLL_MS)
  }, [])

  const follow = useCallback(
    (id: number, record: Level3DirectRecord) => {
      const next = phaseOf(record)
      setPhase(next)
      if (next.kind === 'confirming') {
        poll(id, record.plan, 0)
      }
    },
    [poll],
  )

  const start = useCallback(() => {
    stop()
    const id = run.current
    const { owner: controller, chainId: walletChainId } = walletRef.current
    if (!controller) {
      return
    }
    if (walletChainId !== LEVEL3_DIRECT_CHAIN_ID) {
      setPhase({ kind: 'failed', failure: { reason: 'wrongChain' } })
      return
    }
    setPhase({ kind: 'loading' })
    planLevel3Direct({ controller, chainId: LEVEL3_DIRECT_CHAIN_ID })
      .then((record) => {
        if (id !== run.current) {
          return
        }
        assertLevel3DirectPlan(record.plan, { controller, chainId: LEVEL3_DIRECT_CHAIN_ID })
        follow(id, record)
      })
      .catch((error: unknown) => {
        if (id === run.current) {
          getLogger().warn('useLevel3DirectAuthorization', 'start', 'plan refused', { error })
          setPhase({ kind: 'failed', failure: failureOf(error) })
        }
      })
  }, [follow, stop])

  const approve = useCallback(() => {
    if (phase.kind !== 'review') {
      return
    }
    const { plan } = phase
    const id = run.current
    const current = (): { controller: Address; client: NonNullable<typeof walletClient> } => {
      const wallet = walletRef.current
      if (
        id !== run.current ||
        !wallet.owner ||
        !wallet.walletClient ||
        wallet.owner !== plan.controller ||
        wallet.chainId !== plan.chainId
      ) {
        throw new Level3DirectCheckError('the wallet changed during authorization')
      }
      return { controller: wallet.owner, client: wallet.walletClient }
    }
    const steps = async (): Promise<void> => {
      current()
      setPhase({ kind: 'preparing', plan })
      const prepared = await prepareLevel3Direct(binding(plan))
      if (id !== run.current) {
        return
      }
      if (prepared.plan.planHash !== plan.planHash) {
        throw new Level3DirectCheckError('the prepared plan is not the reviewed plan')
      }
      if (prepared.state !== 'SPONSORED' && prepared.state !== 'REJECTED') {
        follow(id, prepared)
        return
      }
      const typedData = level3DirectTypedDataToSign(prepared)
      setPhase({ kind: 'signing', plan })
      const { controller, client } = current()
      let signature: Hex
      try {
        signature = await client.signTypedData({ account: controller, ...typedData })
      } catch (error) {
        if (id === run.current && didUserReject(error)) {
          setPhase({ kind: 'review', plan, notice: 'signatureRejected' })
          return
        }
        throw error
      }
      current()
      setPhase({ kind: 'submitting', plan })
      const submitted = await submitLevel3Direct({ ...binding(plan), signature })
      if (id !== run.current) {
        return
      }
      if (submitted.kind === 'unknown') {
        setPhase({ kind: 'confirming', plan, exhausted: false })
        poll(id, plan, 0)
        return
      }
      follow(id, submitted.record)
    }
    steps().catch((error: unknown) => {
      if (id === run.current) {
        getLogger().warn('useLevel3DirectAuthorization', 'approve', 'authorization stopped', {
          error,
        })
        setPhase({ kind: 'failed', failure: failureOf(error) })
      }
    })
  }, [follow, phase, poll])

  const recheck = useCallback(() => {
    if (phase.kind !== 'confirming' || !phase.exhausted) {
      return
    }
    stop()
    setPhase({ ...phase, exhausted: false })
    poll(run.current, phase.plan, 0)
  }, [phase, poll, stop])

  const reset = useCallback(() => {
    stop()
    setPhase({ kind: 'idle' })
  }, [stop])

  return { phase, start, approve, recheck, reset }
}
