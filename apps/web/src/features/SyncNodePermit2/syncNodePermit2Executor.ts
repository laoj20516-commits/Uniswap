import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import type { controlledUserOperationTypedData } from 'features/SyncNodePermit2/controlled4337Account'
import {
  prepareSponsoredUserOperation,
  sendSignedUserOperation,
  type SyncNodeDirect4337Chain,
  type SyncNodePreparedUserOperation,
} from 'features/SyncNodePermit2/syncNodeDirect4337'
import {
  SYNCNODE_BUNDLER_FEE_TOO_LOW,
  SYNCNODE_RPC_MALFORMED,
  SyncNodeRpcError,
  activateSyncNodePermit2,
  fetchSyncNodePermit2Status,
  prepareSyncNodePermit2Permit,
  type SyncNodeAccountCall,
  type SyncNodePermit2ActivationStatus,
  type SyncNodePermit2Payload,
  type SyncNodePermit2Plan,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import type { SyncNodePermit2Progress } from 'features/SyncNodePermit2/syncNodePermit2Storage'
import { encodeFunctionData, erc20Abi, isAddressEqual, parseAbi, type Hex } from 'viem'

export const SYNCNODE_ACTIVATION_POLL = { intervalMs: 5_000, maxChecks: 36 }
/** Slack on top of the plan TTL for clock skew between this browser and chain time. */
const EXPIRATION_SLACK_SECONDS = 900
/** The server hands out 10-minute signing windows; anything far longer is not one it issued. */
const MAX_SIGNING_WINDOW_SECONDS = 3_600

type SyncNodePermitSinglePayload = Extract<SyncNodePermit2Payload, { method: 'PERMIT2' }>
type SyncNodeErc2612Payload = Extract<SyncNodePermit2Payload, { method: 'ERC2612' }>

function syncNodePermitTypedData(payload: SyncNodePermitSinglePayload) {
  const { permit } = payload
  return {
    domain: { name: 'Permit2', chainId: payload.chainId, verifyingContract: payload.permit2 },
    types: {
      PermitDetails: [
        { name: 'token', type: 'address' },
        { name: 'amount', type: 'uint160' },
        { name: 'expiration', type: 'uint48' },
        { name: 'nonce', type: 'uint48' },
      ],
      PermitSingle: [
        { name: 'details', type: 'PermitDetails' },
        { name: 'spender', type: 'address' },
        { name: 'sigDeadline', type: 'uint256' },
      ],
    },
    primaryType: 'PermitSingle',
    message: {
      details: {
        token: permit.details.token,
        amount: permit.details.amount,
        expiration: permit.details.expiration,
        nonce: permit.details.nonce,
      },
      spender: permit.spender,
      sigDeadline: permit.sigDeadline,
    },
  } as const
}

/** The token's own EIP-2612 `Permit`: the owner signs it to the token, which the spender then submits. */
function syncNodeErc2612TypedData(payload: SyncNodeErc2612Payload) {
  const { erc2612 } = payload
  return {
    domain: erc2612.domain,
    types: {
      Permit: [
        { name: 'owner', type: 'address' },
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
      ],
    },
    primaryType: 'Permit',
    message: {
      owner: erc2612.owner,
      spender: erc2612.spender,
      value: erc2612.value,
      nonce: erc2612.nonce,
      deadline: erc2612.deadline,
    },
  } as const
}

export type SyncNodeSignatureTypedData =
  | ReturnType<typeof syncNodePermitTypedData>
  | ReturnType<typeof syncNodeErc2612TypedData>
  | ReturnType<typeof controlledUserOperationTypedData>

function signatureTypedData(payload: SyncNodePermit2Payload): SyncNodeSignatureTypedData {
  return payload.method === 'ERC2612' ? syncNodeErc2612TypedData(payload) : syncNodePermitTypedData(payload)
}

interface SyncNodePermit2Wallet {
  /** `eth_signTypedData_v4` by the connected owner: a permit, or the controller's UserOperation approval. */
  signTypedData(typedData: SyncNodeSignatureTypedData): Promise<Hex>
}

export interface SyncNodePermit2ExecutorApi {
  preparePermit: typeof prepareSyncNodePermit2Permit
  activate: typeof activateSyncNodePermit2
  status: typeof fetchSyncNodePermit2Status
  prepareUserOperation: typeof prepareSponsoredUserOperation
  sendUserOperation: typeof sendSignedUserOperation
}

const defaultApi: SyncNodePermit2ExecutorApi = {
  preparePermit: prepareSyncNodePermit2Permit,
  activate: activateSyncNodePermit2,
  status: fetchSyncNodePermit2Status,
  prepareUserOperation: prepareSponsoredUserOperation,
  sendUserOperation: sendSignedUserOperation,
}

export type SyncNodePermit2Step =
  | { kind: 'sponsoringBatch' }
  | { kind: 'signingBatch' }
  | { kind: 'submittingBatch' }
  | { kind: 'preparing' }
  | { kind: 'signing' }
  | { kind: 'submitting' }
  | { kind: 'confirming'; hash?: Hex }

export type SyncNodePermit2Result =
  | { kind: 'confirmed'; hash: Hex; grantedAmount: bigint }
  /** Signature or UserOperation handed over, outcome unknown: status by plan id only, never sign or send again. */
  | { kind: 'activationPending'; hash?: Hex }
  /**
   * The owner declined to sign the UserOperation. The paymaster already reserved this plan for it,
   * so the next attempt needs a new plan.
   */
  | { kind: 'batchRejected' }
  /**
   * The bundler refused the signed UserOperation because the gas price rose past its fees while the
   * owner signed. Nothing was relayed, and the plan is reserved for that operation: re-quoting needs a new plan.
   */
  | { kind: 'batchFeeOutdated' }
  | { kind: 'signatureRejected' }
  | { kind: 'failed'; message: string }
  | { kind: 'aborted' }

export class SyncNodeWalletChangedError extends Error {
  constructor() {
    super('The connected account or network changed; the authorization stopped')
    this.name = 'SyncNodeWalletChangedError'
  }
}

class AbortedError extends Error {}

export interface SyncNodePermit2ExecutorDeps {
  plan: SyncNodePermit2Plan
  progress: SyncNodePermit2Progress
  saveProgress: (progress: SyncNodePermit2Progress) => void
  wallet: SyncNodePermit2Wallet
  /** Reads of the execution account on the plan chain (nonce, code) for the Direct4337 path. */
  accountChain: SyncNodeDirect4337Chain
  /** Throws {@link SyncNodeWalletChangedError} unless the account and chain are the ones the run started with. */
  assertWallet: () => void
  signal: AbortSignal
  isUserRejection: (error: unknown) => boolean
  onStep: (step: SyncNodePermit2Step) => void
  nowSeconds?: () => number
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  api?: SyncNodePermit2ExecutorApi
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort(): void {
      clearTimeout(timer)
      resolve()
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const permit2ApproveAbi = parseAbi([
  'function approve(address token,address spender,uint160 amount,uint48 expiration)',
])
const activatePermit2AllowanceAbi = parseAbi(['function activatePermit2Allowance(address token)'])

/**
 * The batch the disclosed terms imply, with a label per call. The execution account's ERC-20
 * allowance to Permit2 ends exactly at the amount: no ERC-20 call when it already is, `approve(Permit2,
 * amount)` from zero, and `approve(Permit2, 0)` first from any other value (smaller or larger). Then
 * `Permit2.approve(token, spender, amount, expiration)` and `spender.activatePermit2Allowance(token)`.
 */
function expectedAccountBatch(plan: SyncNodePermit2Plan, permit2Expiration: number): { label: string; call: SyncNodeAccountCall }[] {
  const erc20Approve = (amount: bigint, kind: SyncNodeAccountCall['kind']): SyncNodeAccountCall => ({
    to: plan.token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [plan.permit2, amount] }),
    kind,
  })
  const exact = plan.allowance === plan.amount
  return [
    ...(!exact && plan.allowance > 0n ? [{ label: 'approve(Permit2, 0)', call: erc20Approve(0n, 'ERC20_APPROVE_ZERO') }] : []),
    ...(!exact ? [{ label: 'approve(Permit2, amount)', call: erc20Approve(plan.amount, 'ERC20_APPROVE_PERMIT2') }] : []),
    {
      label: 'Permit2.approve',
      call: {
        to: plan.permit2,
        data: encodeFunctionData({
          abi: permit2ApproveAbi,
          functionName: 'approve',
          args: [plan.token, plan.spender, plan.amount, permit2Expiration],
        }),
        kind: 'PERMIT2_APPROVE',
      },
    },
    {
      label: 'activatePermit2Allowance',
      call: {
        to: plan.spender,
        data: encodeFunctionData({ abi: activatePermit2AllowanceAbi, functionName: 'activatePermit2Allowance', args: [plan.token] }),
        kind: 'ACTIVATE',
      },
    },
  ]
}

/** Why the account batch is not exactly the one the disclosed plan describes; null when it is. */
function accountBatchMismatch(plan: SyncNodePermit2Plan, now: number): string | null {
  const batch = plan.accountBatch
  if (!batch) {
    return 'the plan has no account batch'
  }
  if (!isAddressEqual(batch.controller, plan.owner)) {
    return 'account batch is controlled by another address than the connected one'
  }
  if (batch.expiresAt <= now) {
    return 'the sponsored plan has expired; start again'
  }
  if (batch.expiration <= now || batch.expiration > now + plan.permitTtlSeconds + EXPIRATION_SLACK_SECONDS) {
    return 'account batch Permit2 expiration is outside the disclosed validity'
  }
  const expected = expectedAccountBatch(plan, batch.expiration)
  if (batch.calls.length !== expected.length) {
    return `account batch has ${batch.calls.length} calls, not the ${expected.length} the terms imply`
  }
  const index = expected.findIndex(
    ({ call }, i) =>
      !isAddressEqual(batch.calls[i].to, call.to) ||
      batch.calls[i].data.toLowerCase() !== call.data ||
      batch.calls[i].kind !== call.kind,
  )
  return index === -1 ? null : `account batch call ${index + 1} is not the disclosed ${expected[index].label}`
}

function signingWindowMismatch(deadline: bigint, now: number): string | null {
  return deadline <= BigInt(now) || deadline > BigInt(now + MAX_SIGNING_WINDOW_SECONDS)
    ? 'signature request deadline is not a short signing window'
    : null
}

/** Why the permit to sign is not the one the disclosed plan describes; null when it is. */
function permitPayloadMismatch(plan: SyncNodePermit2Plan, payload: SyncNodePermit2Payload, now: number): string | null {
  if (payload.planId !== plan.id || payload.chainId !== plan.chainId) {
    return 'signature request is for another plan or chain'
  }
  if (payload.method !== plan.method) {
    return `signature request is a ${payload.method} permit, not the disclosed ${plan.method}`
  }
  if (payload.method === 'ERC2612') {
    return erc2612PayloadMismatch(plan, payload, now)
  }
  const { permit } = payload
  if (!isAddressEqual(payload.permit2, plan.permit2) || !isAddressEqual(permit.spender, plan.spender)) {
    return 'signature request names another Permit2 or spender'
  }
  if (!isAddressEqual(permit.details.token, plan.token) || permit.details.amount !== plan.amount) {
    return 'signature request names another token or amount'
  }
  if (permit.details.expiration <= now || permit.details.expiration > now + plan.permitTtlSeconds + EXPIRATION_SLACK_SECONDS) {
    return 'signature request expiration is outside the disclosed validity'
  }
  return signingWindowMismatch(permit.sigDeadline, now)
}

function erc2612PayloadMismatch(plan: SyncNodePermit2Plan, payload: SyncNodeErc2612Payload, now: number): string | null {
  const { erc2612 } = payload
  if (erc2612.domain.chainId !== plan.chainId || !isAddressEqual(erc2612.domain.verifyingContract, plan.token)) {
    return 'signature request is not for the plan token on the plan chain'
  }
  if (!isAddressEqual(erc2612.owner, plan.owner) || !isAddressEqual(erc2612.spender, plan.spender)) {
    return 'signature request names another owner or spender'
  }
  if (erc2612.value !== plan.amount) {
    return 'signature request names another amount'
  }
  return signingWindowMismatch(erc2612.deadline, now)
}

/**
 * The bundler or the gate refused the operation outright (nothing was relayed). Transport failures,
 * server errors and unreadable answers are not refusals.
 */
function isDefinitiveRefusal(error: unknown): boolean {
  if (error instanceof SyncNodeRpcError) {
    return error.reason !== SYNCNODE_RPC_MALFORMED
  }
  return error instanceof SyncNodeApiError && error.status > 0 && error.status < 500
}

/**
 * Runs everything after the user pressed "agree and continue". PERMIT2 / ERC2612: one signature
 * (PermitSingle or the token's EIP-2612 permit), then the relayed activation. ACCOUNT_BATCH: one
 * EIP-712 signature of the execution account's sponsored UserOperation (Direct4337). Nothing ever
 * asks the owner to pay gas. Only call it from that button. Wallet prompts happen only after the
 * account / chain check; the hand-over of the signature or UserOperation is saved first so a
 * refresh resumes instead of repeating.
 */
export async function continueAfterConsent(deps: SyncNodePermit2ExecutorDeps): Promise<SyncNodePermit2Result> {
  const { plan, wallet, signal } = deps
  const api = deps.api ?? defaultApi
  const sleep = deps.sleep ?? defaultSleep
  const nowSeconds = deps.nowSeconds ?? ((): number => Math.floor(Date.now() / 1000))
  let progress = deps.progress

  const save = (next: SyncNodePermit2Progress): void => {
    progress = next
    deps.saveProgress(next)
  }
  const checkpoint = (): void => {
    if (signal.aborted) {
      throw new AbortedError()
    }
  }
  const beforeWalletPrompt = (): void => {
    checkpoint()
    deps.assertWallet()
  }

  /** A failed read settles nothing: it is UNKNOWN and the polling goes on. */
  async function readStatus(): Promise<SyncNodePermit2ActivationStatus> {
    try {
      return await api.status(plan.id)
    } catch {
      return { status: 'UNKNOWN' }
    }
  }

  /**
   * Direct4337: the paymaster sponsors the execution account's UserOperation for exactly the
   * disclosed calls, the owner signs it once as controller (EIP-712), and it goes to the bundler.
   * The signed operation is saved before the hand-over; from then on only the server's status
   * settles it.
   */
  async function sendAccountBatch(): Promise<SyncNodePermit2Result> {
    const mismatch = accountBatchMismatch(plan, nowSeconds())
    const batch = plan.accountBatch
    if (mismatch || !batch) {
      return { kind: 'failed', message: mismatch ?? 'the plan has no account batch' }
    }
    beforeWalletPrompt()
    deps.onStep({ kind: 'sponsoringBatch' })
    let prepared: SyncNodePreparedUserOperation
    try {
      prepared = await api.prepareUserOperation({ planId: plan.id, chainId: plan.chainId, batch, chain: deps.accountChain })
    } catch (error) {
      checkpoint()
      return { kind: 'failed', message: error instanceof Error ? error.message : String(error) }
    }

    beforeWalletPrompt()
    deps.onStep({ kind: 'signingBatch' })
    let signature: Hex
    try {
      signature = await wallet.signTypedData(prepared.typedData)
    } catch (error) {
      checkpoint()
      if (deps.isUserRejection(error)) {
        return { kind: 'batchRejected' }
      }
      throw error
    }
    beforeWalletPrompt()

    save({ ...progress, userOpHash: prepared.userOpHash, activationSubmitted: true })
    deps.onStep({ kind: 'submittingBatch' })
    try {
      await api.sendUserOperation({ prepared, signature })
    } catch (error) {
      if (error instanceof SyncNodeRpcError && error.reason === SYNCNODE_BUNDLER_FEE_TOO_LOW) {
        return { kind: 'batchFeeOutdated' }
      }
      if (isDefinitiveRefusal(error)) {
        return { kind: 'failed', message: error instanceof Error ? error.message : String(error) }
      }
      // A lost or unreadable answer may still have reached the bundler: the server decides.
    }
    checkpoint()
    const first = await readStatus()
    checkpoint()
    return await settleActivation(first)
  }

  async function settleActivation(first: SyncNodePermit2ActivationStatus): Promise<SyncNodePermit2Result> {
    let current = first
    let hash = 'hash' in first ? first.hash : undefined
    for (let check = 0; ; check += 1) {
      if (current.status === 'CONFIRMED') {
        return { kind: 'confirmed', hash: current.hash, grantedAmount: current.grantedAmount }
      }
      if (current.status === 'FAILED') {
        return { kind: 'failed', message: current.message }
      }
      // A signature that never reached the backend can no longer be used once the window closed;
      // a batch the chain never activated by then is not going to.
      if (current.status === 'NOT_STARTED' && nowSeconds() > plan.planExpiresAt + MAX_SIGNING_WINDOW_SECONDS) {
        return {
          kind: 'failed',
          message:
            plan.method === 'ACCOUNT_BATCH'
              ? 'No activation from the authorization batch was found on chain'
              : 'The signature never reached the backend and has expired; nothing was submitted',
        }
      }
      if ('hash' in current && current.hash) {
        hash = current.hash
      }
      deps.onStep({ kind: 'confirming', ...(hash ? { hash } : {}) })
      if (check >= SYNCNODE_ACTIVATION_POLL.maxChecks) {
        return { kind: 'activationPending', ...(hash ? { hash } : {}) }
      }
      await sleep(SYNCNODE_ACTIVATION_POLL.intervalMs, signal)
      checkpoint()
      current = await readStatus()
      checkpoint()
    }
  }

  try {
    if (progress.activationSubmitted) {
      const first = await readStatus()
      checkpoint()
      return await settleActivation(first)
    }

    if (plan.method === 'ACCOUNT_BATCH') {
      return await sendAccountBatch()
    }

    beforeWalletPrompt()
    deps.onStep({ kind: 'preparing' })
    const payload = await api.preparePermit({ planId: plan.id, owner: plan.owner })
    const mismatch = permitPayloadMismatch(plan, payload, nowSeconds())
    if (mismatch) {
      return { kind: 'failed', message: mismatch }
    }

    beforeWalletPrompt()
    deps.onStep({ kind: 'signing' })
    let signature: Hex
    try {
      signature = await wallet.signTypedData(signatureTypedData(payload))
    } catch (error) {
      checkpoint()
      if (deps.isUserRejection(error)) {
        return { kind: 'signatureRejected' }
      }
      throw error
    }
    beforeWalletPrompt()

    save({ ...progress, activationSubmitted: true })
    deps.onStep({ kind: 'submitting' })
    let activation: SyncNodePermit2ActivationStatus
    try {
      activation = await api.activate({ planId: plan.id, owner: plan.owner, signature })
    } catch (error) {
      if (error instanceof SyncNodeApiError && error.status > 0 && error.status < 500) {
        // A definitive refusal: nothing was broadcast.
        return { kind: 'failed', message: error.message }
      }
      activation = { status: 'UNKNOWN' }
    }
    return await settleActivation(activation)
  } catch (error) {
    if (error instanceof AbortedError) {
      return { kind: 'aborted' }
    }
    return { kind: 'failed', message: error instanceof Error ? error.message : String(error) }
  }
}
