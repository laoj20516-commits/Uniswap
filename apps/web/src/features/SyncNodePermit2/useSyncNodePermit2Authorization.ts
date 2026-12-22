import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { SYNCNODE_ENTRY_POINT_V07, entryPointGetNonceAbi } from 'features/SyncNodePermit2/controlled4337Account'
import type { SyncNodeDirect4337Chain } from 'features/SyncNodePermit2/syncNodeDirect4337'
import { createSyncNodePermit2Plan, type SyncNodePermit2Plan } from 'features/SyncNodePermit2/syncNodePermit2Api'
import {
  continueAfterConsent as runConsent,
  SyncNodeWalletChangedError,
  type SyncNodePermit2Result,
  type SyncNodePermit2Step,
} from 'features/SyncNodePermit2/syncNodePermit2Executor'
import {
  clearSyncNodePermit2Progress,
  readSyncNodePermit2Progress,
  writeSyncNodePermit2Progress,
  type SyncNodePermit2Progress,
} from 'features/SyncNodePermit2/syncNodePermit2Storage'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import { isAddressEqual, type Address, type Hex, type PublicClient, type WalletClient } from 'viem'

/** Why the disclosure shows again: the last attempt ended without anything relayed. */
type SyncNodePermit2Notice = 'batchRejected' | 'batchFeeOutdated' | 'signatureRejected'

export type SyncNodePermit2Phase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'alreadyAuthorized' }
  /** Neither an owner permit nor the sponsored execution account is available; the owner is never asked to pay instead. */
  | { kind: 'noSponsoredPath' }
  /** The owner sent `setTokenDisabled(token, true)`; only the owner can lift it, so there is nothing to sign. */
  | { kind: 'tokenDisabled' }
  /** The spender's frozen lifetime budget for this owner and token is spent; re-authorizing never raises it. */
  | { kind: 'lifetimeBudgetExhausted' }
  | { kind: 'disclosure'; plan: SyncNodePermit2Plan; notice?: SyncNodePermit2Notice }
  | { kind: 'sponsoringBatch'; plan: SyncNodePermit2Plan }
  | { kind: 'signingBatch'; plan: SyncNodePermit2Plan }
  | { kind: 'submittingBatch'; plan: SyncNodePermit2Plan }
  | { kind: 'preparing'; plan: SyncNodePermit2Plan }
  | { kind: 'signing'; plan: SyncNodePermit2Plan }
  | { kind: 'submitting'; plan: SyncNodePermit2Plan }
  /** Signature or UserOperation handed over, outcome not known yet: status checks only — never a new one. */
  | { kind: 'confirming'; plan: SyncNodePermit2Plan; hash?: Hex; exhausted: boolean }
  | { kind: 'confirmed'; plan: SyncNodePermit2Plan; hash: Hex; grantedAmount: bigint }
  | { kind: 'failed'; message: string }

type SyncNodePermit2PrepareMode = 'auto' | 'manual'

interface SyncNodePermit2Authorization {
  phase: SyncNodePermit2Phase
  /** Loads (or resumes) a plan; shows the disclosure only when there is something to authorize. */
  prepare: (mode: SyncNodePermit2PrepareMode) => Promise<void>
  /** The "agree and continue" button: one signature (permit or sponsored UserOperation), then the activation. */
  continueAfterConsent: () => Promise<void>
  /** From an exhausted `confirming`: check the same plan again. */
  recheck: () => Promise<void>
  dismiss: () => void
}

/** Owners with a run in progress in any mounted copy of the hook (connect entry and settings). */
const ownersInFlight = new Set<string>()

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function phaseForStep(plan: SyncNodePermit2Plan, step: SyncNodePermit2Step): SyncNodePermit2Phase {
  switch (step.kind) {
    case 'confirming':
      return { kind: 'confirming', plan, ...(step.hash ? { hash: step.hash } : {}), exhausted: false }
    default:
      return { kind: step.kind, plan }
  }
}

export function useSyncNodePermit2Authorization(input: {
  owner?: Address
  chainId?: number
  connectorId?: string
  walletClient?: WalletClient
  /** Reads on the SyncNode chain: the execution account's EntryPoint nonce and code (Direct4337). */
  publicClient?: PublicClient
}): SyncNodePermit2Authorization {
  const { owner, chainId, connectorId, walletClient, publicClient } = input
  const [phase, setPhase] = useState<SyncNodePermit2Phase>({ kind: 'idle' })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const walletRef = useRef({ owner, chainId, connectorId, walletClient, publicClient })
  walletRef.current = { owner, chainId, connectorId, walletClient, publicClient }
  /** Bumped on dismiss, wallet change and unmount: results of older runs are dropped. */
  const runRef = useRef(0)
  const abortRef = useRef<AbortController | undefined>(undefined)
  const runningRef = useRef(false)

  const reset = useCallback(() => {
    runRef.current += 1
    abortRef.current?.abort()
    abortRef.current = undefined
    setPhase({ kind: 'idle' })
  }, [])

  useEffect(() => {
    reset()
  }, [owner, chainId, connectorId, reset])

  useEffect(
    () => () => {
      runRef.current += 1
      abortRef.current?.abort()
    },
    [],
  )

  /** Asks the server for a new plan and shows its disclosure; `notice` says why it replaced the last one. */
  const loadPlan = useCallback(
    async (
      run: number,
      request: { owner: Address; chainId: number },
      mode: SyncNodePermit2PrepareMode,
      notice?: 'batchRejected' | 'batchFeeOutdated',
    ): Promise<void> => {
      setPhase({ kind: 'loading' })
      try {
        const plan = await createSyncNodePermit2Plan(request)
        if (run !== runRef.current) {
          return
        }
        if (plan.alreadyAuthorized) {
          setPhase(mode === 'auto' ? { kind: 'idle' } : { kind: 'alreadyAuthorized' })
          return
        }
        setPhase({ kind: 'disclosure', plan, ...(notice ? { notice } : {}) })
      } catch (error) {
        if (run !== runRef.current) {
          return
        }
        if (mode === 'auto' && error instanceof SyncNodeApiError && error.status === 404) {
          getLogger().info('useSyncNodePermit2Authorization', 'prepare', 'SyncNode Permit2 flow is not configured')
          setPhase({ kind: 'idle' })
          return
        }
        if (error instanceof SyncNodeApiError && error.code === 'NO_SPONSORED_PATH') {
          setPhase({ kind: 'noSponsoredPath' })
          return
        }
        if (error instanceof SyncNodeApiError && error.code === 'TOKEN_DISABLED') {
          setPhase(mode === 'auto' ? { kind: 'idle' } : { kind: 'tokenDisabled' })
          return
        }
        if (error instanceof SyncNodeApiError && error.code === 'LIFETIME_BUDGET_EXHAUSTED') {
          setPhase(mode === 'auto' ? { kind: 'idle' } : { kind: 'lifetimeBudgetExhausted' })
          return
        }
        setPhase({ kind: 'failed', message: messageOf(error) })
      }
    },
    [],
  )

  const execute = useCallback(
    async (progress: SyncNodePermit2Progress) => {
      const { plan } = progress
      const start = walletRef.current
      const lockKey = `${plan.chainId}:${plan.owner}`
      if (runningRef.current || ownersInFlight.has(lockKey) || !start.owner || start.chainId !== plan.chainId) {
        return
      }
      /** The latest client, only while it still belongs to the account, chain and connector the run started with. */
      const currentClient = (): WalletClient => {
        const now = walletRef.current
        const client = now.walletClient
        if (
          !client?.account ||
          !isAddressEqual(client.account.address, plan.owner) ||
          now.owner !== start.owner ||
          now.chainId !== start.chainId ||
          now.connectorId !== start.connectorId
        ) {
          throw new SyncNodeWalletChangedError()
        }
        return client
      }
      const planChainReader = (): PublicClient => {
        const client = walletRef.current.publicClient
        if (!client || client.chain?.id !== plan.chainId) {
          throw new Error('No reader for the plan chain is available; reconnect and try again')
        }
        return client
      }
      const accountChain: SyncNodeDirect4337Chain = {
        getNonce: (account) =>
          planChainReader().readContract({
            address: SYNCNODE_ENTRY_POINT_V07,
            abi: entryPointGetNonceAbi,
            functionName: 'getNonce',
            args: [account, 0n],
          }),
        getCode: (account) => planChainReader().getCode({ address: account }),
      }
      const run = runRef.current
      const controller = new AbortController()
      abortRef.current?.abort()
      abortRef.current = controller
      runningRef.current = true
      ownersInFlight.add(lockKey)

      writeSyncNodePermit2Progress(progress)
      let result: SyncNodePermit2Result
      try {
        result = await runConsent({
          plan,
          progress,
          saveProgress: writeSyncNodePermit2Progress,
          signal: controller.signal,
          isUserRejection: didUserReject,
          assertWallet: () => {
            currentClient()
          },
          accountChain,
          wallet: {
            signTypedData: (typedData) => {
              const client = currentClient()
              // viem infers the typed-data generics from one shape, so the union is narrowed per call.
              switch (typedData.primaryType) {
                case 'Permit':
                  return client.signTypedData({ account: plan.owner, ...typedData })
                case 'PermitSingle':
                  return client.signTypedData({ account: plan.owner, ...typedData })
                default:
                  return client.signTypedData({ account: plan.owner, ...typedData })
              }
            },
          },
          onStep: (step) => {
            if (run === runRef.current) {
              setPhase(phaseForStep(plan, step))
            }
          },
        })
      } finally {
        runningRef.current = false
        ownersInFlight.delete(lockKey)
        if (abortRef.current === controller) {
          abortRef.current = undefined
        }
      }

      if (
        result.kind === 'confirmed' ||
        result.kind === 'failed' ||
        result.kind === 'batchRejected' ||
        result.kind === 'batchFeeOutdated'
      ) {
        clearSyncNodePermit2Progress(plan.owner, plan.chainId)
      }
      if (run !== runRef.current) {
        return
      }
      switch (result.kind) {
        case 'confirmed':
          setPhase({ kind: 'confirmed', plan, hash: result.hash, grantedAmount: result.grantedAmount })
          return
        case 'activationPending':
          setPhase({ kind: 'confirming', plan, ...(result.hash ? { hash: result.hash } : {}), exhausted: true })
          return
        case 'batchRejected':
        case 'batchFeeOutdated':
          // The paymaster reserved the plan for that operation; agreeing again needs a new plan.
          runRef.current += 1
          await loadPlan(runRef.current, { owner: plan.owner, chainId: plan.chainId }, 'manual', result.kind)
          return
        case 'signatureRejected':
          setPhase({ kind: 'disclosure', plan, notice: 'signatureRejected' })
          return
        case 'failed':
          setPhase({ kind: 'failed', message: result.message })
          return
        case 'aborted':
          return
      }
    },
    [loadPlan],
  )

  const prepare = useCallback(
    async (mode: SyncNodePermit2PrepareMode) => {
      if (!owner || chainId === undefined || runningRef.current) {
        return
      }
      runRef.current += 1
      const run = runRef.current
      const saved = readSyncNodePermit2Progress(owner, chainId)
      if (saved?.activationSubmitted) {
        // The signature or UserOperation was handed over before a refresh: settle it, never ask again.
        setPhase({ kind: 'confirming', plan: saved.plan, exhausted: false })
        await execute(saved)
        return
      }
      if (saved) {
        clearSyncNodePermit2Progress(owner, chainId)
      }
      await loadPlan(run, { owner, chainId }, mode)
    },
    [chainId, execute, loadPlan, owner],
  )

  const continueAfterConsent = useCallback(async () => {
    const current = phaseRef.current
    if (current.kind !== 'disclosure') {
      return
    }
    const saved = readSyncNodePermit2Progress(current.plan.owner, current.plan.chainId)
    await execute(
      saved && saved.plan.id === current.plan.id
        ? saved
        : { plan: current.plan, activationSubmitted: false },
    )
  }, [execute])

  const recheck = useCallback(async () => {
    const current = phaseRef.current
    if (!(current.kind === 'confirming' && current.exhausted)) {
      return
    }
    const saved = readSyncNodePermit2Progress(current.plan.owner, current.plan.chainId)
    if (!saved || saved.plan.id !== current.plan.id) {
      setPhase({ kind: 'failed', message: 'The saved authorization progress is missing; check Smart wallet settings' })
      return
    }
    await execute(saved)
  }, [execute])

  return { phase, prepare, continueAfterConsent, recheck, dismiss: reset }
}
