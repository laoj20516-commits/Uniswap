import {
  decodeEventLog,
  encodeAbiParameters,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseAbiParameters,
  recoverMessageAddress,
  recoverTypedDataAddress,
  type Address,
  type Hex,
} from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { controlledUserOperationTypedData } from '../sponsored/accounts.js'
import {
  sponsoredUserOperationHash,
  verifyExecutedUserOperation,
} from '../sponsored/executionEvidence.js'
import {
  decodeSponsorPaymasterData,
  encodeSponsorPaymasterData,
  maxUserOperationCost,
  sponsorPaymasterHash,
  STUB_SIGNATURE,
  type SignableUserOperation,
} from '../sponsored/userOperation.js'
import {
  assertDirect4337Plan,
  assertDirect4337Ready,
  type Direct4337ExpiryProof,
  type Direct4337Plan,
  type Direct4337Reads,
} from './direct4337Plan.js'
import { assertDirect4337Plan as assertLegacyPlan } from './direct4337PlanLegacy.js'

export type Direct4337State =
  | 'ISSUED'
  | 'RESERVED'
  | 'SPONSORED'
  | 'SIGNED'
  | 'SUBMITTING'
  | 'UNKNOWN'
  | 'CONFIRMED'
  | 'REVERTED'
  | 'PENDING_VERIFICATION'
  | 'REJECTED'
  | 'EXPIRED'
export interface Direct4337Record {
  plan: Direct4337Plan
  state: Direct4337State
  operation?: SignableUserOperation
  paymasterData?: Hex
  signature?: Hex
  userOpHash?: Hex
  txHash?: Hex
  validUntil?: bigint
  verificationErrorCode?: string
}

/** Production implementations MUST persist before returning and atomically reserve budget + sender/nonce.
 * UNKNOWN is an open reservation; timeout/restart never grants permission to sign a replacement. */
export interface Direct4337Store {
  issue(plan: Direct4337Plan): Promise<Direct4337Record>
  get(planId: string): Promise<Direct4337Record>
  reserve(
    planId: string,
    planHash: Hex,
    operation: SignableUserOperation,
    cost: bigint,
    validUntil?: bigint,
  ): Promise<Direct4337Record>
  expire(planId: string, proof: Direct4337ExpiryProof): Promise<Direct4337Record>
  cas(
    planId: string,
    from: readonly Direct4337State[],
    patch: Partial<Omit<Direct4337Record, 'plan'>>,
  ): Promise<Direct4337Record>
}

export interface Direct4337SponsorConfig {
  maxCostWei: bigint
  maxGas: bigint
  maxPreVerificationGas: bigint
  maxPriorityFeeWei: bigint
  maxFeeWei: bigint
  verificationGas: bigint
  validitySeconds: bigint
}

function sameOperation(left: SignableUserOperation, right: SignableUserOperation): boolean {
  return operationFingerprint(left) === operationFingerprint(right)
}

export function operationFingerprint(op: SignableUserOperation): Hex {
  if (op.deployment !== undefined) throw new Error('READY_ACCOUNT_ONLY')
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        'address,uint256,bytes,uint256,uint256,uint256,uint256,uint256,uint256,uint256',
      ),
      [
        op.sender,
        op.nonce,
        op.callData,
        op.callGasLimit,
        op.verificationGasLimit,
        op.preVerificationGas,
        op.maxFeePerGas,
        op.maxPriorityFeePerGas,
        op.paymasterVerificationGasLimit,
        op.paymasterPostOpGasLimit,
      ],
    ),
  )
}

export function assertDirect4337Operation(
  plan: Direct4337Plan,
  op: SignableUserOperation,
  config: Direct4337SponsorConfig,
): void {
  assertDirect4337Plan(plan)
  operationFingerprint(op)
  if (
    !isAddressEqual(op.sender, plan.executionAccount) ||
    op.nonce !== plan.nonce ||
    op.callData.toLowerCase() !== plan.callData.toLowerCase()
  )
    throw new Error('CANONICAL_OPERATION_MISMATCH')
  const gas = [
    op.callGasLimit,
    op.verificationGasLimit,
    op.preVerificationGas,
    op.paymasterVerificationGasLimit,
  ]
  if (
    gas.some((value) => value <= 0n || value >= 1n << 128n) ||
    op.paymasterPostOpGasLimit !== 0n ||
    op.paymasterVerificationGasLimit !== config.verificationGas ||
    gas.reduce((a, b) => a + b, 0n) > config.maxGas ||
    op.preVerificationGas > config.maxPreVerificationGas
  )
    throw new Error('GAS_LIMIT')
  if (
    op.maxFeePerGas <= 0n ||
    op.maxFeePerGas >= 1n << 128n ||
    op.maxPriorityFeePerGas < 0n ||
    op.maxPriorityFeePerGas > op.maxFeePerGas ||
    op.maxFeePerGas > config.maxFeeWei ||
    op.maxPriorityFeePerGas > config.maxPriorityFeeWei ||
    maxUserOperationCost(op) > config.maxCostWei
  )
    throw new Error('FEE_LIMIT')
}

/** ERC-7677 two-stage service, sharing the repository's v0.7 codec and signer digest.
 * It cannot issue sponsored data for another account family or mutate a reserved operation. */
export class Direct4337Sponsor {
  constructor(
    readonly reads: Direct4337Reads,
    readonly store: Direct4337Store,
    readonly config: Direct4337SponsorConfig,
    readonly signPaymasterHash: (hash: Hex) => Promise<Hex>,
  ) {
    if (Object.values(config).some((value) => value <= 0n))
      throw new Error('SPONSOR_LIMITS_REQUIRED')
  }

  async stub(
    planId: string,
    planHash: Hex,
  ): Promise<{
    paymaster: Address
    paymasterData: Hex
    paymasterVerificationGasLimit: bigint
    paymasterPostOpGasLimit: bigint
    isFinal: false
  }> {
    const { plan, state } = await this.store.get(planId)
    if (state !== 'ISSUED' || plan.planHash !== planHash) throw new Error('PLAN_NOT_ISSUED')
    await assertDirect4337Ready(plan, this.reads)
    return {
      paymaster: plan.binding.paymaster,
      paymasterData: encodeSponsorPaymasterData({
        validUntil: Number(plan.expiresAt),
        validAfter: 0,
        signature: STUB_SIGNATURE,
      }),
      paymasterVerificationGasLimit: this.config.verificationGas,
      paymasterPostOpGasLimit: 0n,
      isFinal: false,
    }
  }

  async final(
    planId: string,
    planHash: Hex,
    operation: SignableUserOperation,
  ): Promise<Direct4337Record> {
    const current = await this.store.get(planId)
    if (current.plan.planHash !== planHash) throw new Error('PLAN_HASH_MISMATCH')
    assertDirect4337Operation(current.plan, operation, this.config)
    if (current.state === 'EXPIRED') throw new Error('PLAN_EXPIRED')
    if (current.operation !== undefined) {
      if (!sameOperation(current.operation, operation)) throw new Error('RESERVATION_CONFLICT')
      // Identical retries return the persisted authorization; never sign a new validity window.
      if (current.paymasterData !== undefined) return current
      throw new Error('RESERVATION_PENDING_RECOVERY')
    }
    await assertDirect4337Ready(current.plan, this.reads)
    const record = await this.store.reserve(
      planId,
      planHash,
      operation,
      maxUserOperationCost(operation),
      current.plan.expiresAt < current.plan.createdAt + this.config.validitySeconds
        ? current.plan.expiresAt
        : current.plan.createdAt + this.config.validitySeconds,
    )
    if (
      record.state !== 'RESERVED' ||
      record.operation === undefined ||
      !sameOperation(record.operation, operation)
    )
      throw new Error('RESERVATION_CONFLICT')
    // Only the CAS winner may sign. A crash here remains reserved and needs explicit recovery.
    return this.finishReservation(record)
  }

  /** A signer outage can retry the reserved bytes with the original deterministic window.
   * This never releases its nonce/budget, extends validity or accepts replacement fees. */
  async recoverReserved(planId: string): Promise<Direct4337Record> {
    const record = await this.store.get(planId)
    if (record.paymasterData !== undefined) return record
    if (record.state !== 'RESERVED' || record.operation === undefined)
      throw new Error('NO_RESERVED_OPERATION')
    await assertDirect4337Ready(record.plan, this.reads)
    return this.finishReservation(record)
  }

  async expire(planId: string): Promise<Direct4337Record> {
    const record = await this.store.get(planId)
    if (['EXPIRED', 'CONFIRMED', 'REVERTED'].includes(record.state)) return record
    // Expiry cleanup is optional. Failure to obtain a proof must never release a reservation
    // or block the independently validated normal signing/submission path.
    let proof: Direct4337ExpiryProof
    try {
      proof = await this.reads.expiryProof(record.plan)
    } catch {
      console.warn(
        JSON.stringify({
          event: 'level3-direct4337-expiry-deferred',
          code: 'EXPIRY_PROOF_UNAVAILABLE',
          planId: record.plan.planId,
        }),
      )
      return this.store.get(planId)
    }
    // Keep database/proof validation errors outside the catch.
    return this.store.expire(planId, proof)
  }

  private async finishReservation(current: Direct4337Record): Promise<Direct4337Record> {
    const operation = current.operation
    if (operation === undefined) throw new Error('RESERVED_OPERATION_MISSING')
    assertDirect4337Operation(current.plan, operation, this.config)
    const now = await this.reads.timestamp()
    // Old records without this field are held through plan.expiresAt, never shortened.
    const validUntil = current.validUntil ?? current.plan.expiresAt
    if (validUntil <= now) throw new Error('PLAN_EXPIRED')
    // validAfter 0, as Level 2's paymaster gate: bundlers compare validAfter with their wall clock
    // (Alto refuses validAfter > now - 5), so the issuing block's timestamp would be refused
    // intermittently. The signature cannot predate the plan anyway; validUntil bounds the window.
    const hash = sponsorPaymasterHash({
      op: operation,
      chainId: current.plan.chainId,
      paymaster: current.plan.binding.paymaster,
      validUntil: Number(validUntil),
      validAfter: 0,
    })
    const signature = await this.signPaymasterHash(hash)
    if (
      signature.length !== 132 ||
      !isAddressEqual(
        await recoverMessageAddress({ message: { raw: hash }, signature }),
        current.plan.binding.paymasterSigner,
      )
    )
      throw new Error('SPONSOR_SIGNATURE_MISMATCH')
    const paymasterData = encodeSponsorPaymasterData({
      validUntil: Number(validUntil),
      validAfter: 0,
      signature,
    })
    const userOpHash = sponsoredUserOperationHash({
      op: operation,
      paymaster: current.plan.binding.paymaster,
      paymasterData,
      entryPoint: current.plan.binding.entryPoint,
      chainId: current.plan.chainId,
    })
    return this.store.cas(current.plan.planId, ['RESERVED'], {
      state: 'SPONSORED',
      paymasterData,
      userOpHash,
    })
  }
}

export interface Direct4337Transport {
  estimate(
    plan: Direct4337Plan,
    stub: Awaited<ReturnType<Direct4337Sponsor['stub']>>,
  ): Promise<SignableUserOperation>
  /** No wallet_sendCalls, eth_sendTransaction, initCode or self-funded fallback exists here. */
  submit(
    record: Required<
      Pick<Direct4337Record, 'operation' | 'signature' | 'paymasterData' | 'userOpHash'>
    > & { plan: Direct4337Plan },
  ): Promise<Hex>
}

export class Direct4337Adapter {
  constructor(readonly sponsor: Direct4337Sponsor, readonly transport: Direct4337Transport) {}

  async authorize(
    plan: Direct4337Plan,
    approve: (plan: Direct4337Plan) => Promise<boolean>,
    sign: (typedData: ReturnType<typeof controlledUserOperationTypedData>) => Promise<Hex>,
  ): Promise<Direct4337Record> {
    // Snapshot prevents callbacks mutating the approved object while waiting for the wallet.
    const snapshot = structuredClone(plan)
    assertDirect4337Plan(snapshot)
    await this.sponsor.store.issue(snapshot)
    const issued = await this.sponsor.expire(snapshot.planId)
    if (issued.state === 'EXPIRED') throw new Error('PLAN_EXPIRED_NEW_PLAN_REQUIRED')
    if (['SIGNED', 'SUBMITTING', 'UNKNOWN'].includes(issued.state))
      return this.resume(snapshot.planId)
    await assertDirect4337Ready(snapshot, this.sponsor.reads)
    if (!(await approve(structuredClone(snapshot)))) throw new Error('USER_REJECTED')
    let sponsored: Direct4337Record
    if (issued.state === 'SPONSORED' || issued.state === 'REJECTED') sponsored = issued
    else if (issued.state === 'RESERVED')
      sponsored = await this.sponsor.recoverReserved(snapshot.planId)
    else {
      const stub = await this.sponsor.stub(snapshot.planId, snapshot.planHash)
      const operation = await this.transport.estimate(structuredClone(snapshot), stub)
      sponsored = await this.sponsor.final(snapshot.planId, snapshot.planHash, operation)
    }
    if (
      sponsored.userOpHash === undefined ||
      sponsored.paymasterData === undefined ||
      sponsored.operation === undefined
    )
      throw new Error('SPONSORSHIP_MISSING')
    const now = await this.sponsor.reads.timestamp()
    const validity = decodeSponsorPaymasterData(sponsored.paymasterData)
    if (
      validity === null ||
      BigInt(validity.validUntil) <= now ||
      BigInt(validity.validUntil) > snapshot.expiresAt
    )
      throw new Error('SPONSORSHIP_EXPIRED')
    const typedData = controlledUserOperationTypedData({
      account: snapshot.executionAccount,
      chainId: snapshot.chainId,
      userOpHash: sponsored.userOpHash,
    })
    let signature: Hex
    try {
      signature = await sign(typedData)
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 4001) {
        await this.sponsor.store.cas(snapshot.planId, ['SPONSORED', 'REJECTED'], {
          state: 'REJECTED',
        })
      }
      throw error
    }
    if (
      signature.length !== 132 ||
      !isAddressEqual(
        await recoverTypedDataAddress({ ...typedData, signature }),
        snapshot.controller,
      )
    )
      throw new Error('CONTROLLER_SIGNATURE_MISMATCH')
    await assertDirect4337Ready(snapshot, this.sponsor.reads)
    await this.sponsor.store.cas(snapshot.planId, ['SPONSORED', 'REJECTED'], {
      state: 'SIGNED',
      signature,
    })
    return this.resume(snapshot.planId)
  }

  /** Recovery resends precisely the persisted signed operation. No new nonce, fees or signature. */
  async resume(planId: string): Promise<Direct4337Record> {
    const record = await this.sponsor.store.get(planId)
    if (record.state === 'CONFIRMED' || record.state === 'REVERTED' || record.state === 'EXPIRED')
      return record
    if (record.state === 'PENDING_VERIFICATION') throw new Error('VERIFICATION_PENDING')
    const { operation, signature, paymasterData, userOpHash, plan } = record
    if (
      operation === undefined ||
      signature === undefined ||
      paymasterData === undefined ||
      userOpHash === undefined
    )
      throw new Error('SIGNED_OPERATION_MISSING')
    assertDirect4337Operation(plan, operation, this.sponsor.config)
    const expected = sponsoredUserOperationHash({
      op: operation,
      paymaster: plan.binding.paymaster,
      paymasterData,
      entryPoint: plan.binding.entryPoint,
      chainId: plan.chainId,
    })
    if (
      expected !== userOpHash ||
      !isAddressEqual(
        await recoverTypedDataAddress({
          ...controlledUserOperationTypedData({
            account: plan.executionAccount,
            chainId: plan.chainId,
            userOpHash,
          }),
          signature,
        }),
        plan.controller,
      )
    )
      throw new Error('PERSISTED_OPERATION_CHANGED')
    await this.sponsor.store.cas(planId, ['SIGNED', 'SUBMITTING', 'UNKNOWN'], {
      state: 'SUBMITTING',
    })
    try {
      const returned = await this.transport.submit({
        plan,
        operation,
        signature,
        paymasterData,
        userOpHash,
      })
      if (returned.toLowerCase() !== userOpHash.toLowerCase())
        throw new Error('BUNDLER_HASH_MISMATCH')
    } catch {
      return this.sponsor.store.cas(planId, ['SUBMITTING'], {
        state: 'UNKNOWN',
      })
    }
    // Inclusion is established only by independent receipt verification, never by RPC acceptance.
    return this.sponsor.store.get(planId)
  }

  async confirm(
    planId: string,
    evidence: Direct4337ReceiptEvidence,
    confirmations: bigint,
  ): Promise<Direct4337Record> {
    const record = await this.sponsor.store.get(planId)
    if (record.state === 'CONFIRMED' || record.state === 'REVERTED' || record.state === 'EXPIRED')
      return record
    try {
      const state = verifyDirect4337Receipt(record, evidence, confirmations)
      return this.sponsor.store.cas(planId, ['SUBMITTING', 'UNKNOWN', 'PENDING_VERIFICATION'], {
        state,
        txHash: evidence.txHash,
      })
    } catch (error) {
      if (error instanceof Error && error.message === 'RECEIPT_NOT_FINAL') throw error
      await this.sponsor.store.cas(planId, ['SUBMITTING', 'UNKNOWN', 'PENDING_VERIFICATION'], {
        state: 'PENDING_VERIFICATION',
        verificationErrorCode: 'EVIDENCE_MISMATCH',
      })
      throw error
    }
  }
}

export interface Direct4337ReceiptEvidence {
  chainId: number
  txHash: Hex
  blockHash: Hex
  confirmations: bigint
  status: 'success' | 'reverted'
  transaction: { to: Address | null; input: Hex }
  logs: readonly { address: Address; data: Hex; topics: readonly Hex[] }[]
  /** Read at receipt.blockHash through an independent execution RPC, not the bundler's result. */
  readback: {
    blockHash: Hex
    policyHash: Hex
    activated: boolean
    paused: boolean
    revoked: boolean
    spentLifetime: bigint
    erc20Allowance: bigint
    permit2Amount: bigint
    permit2Expiration: bigint
    permit2Nonce: bigint
  }
}

const activatedAbi = parseAbi([
  'event Activated(address indexed owner, bytes32 indexed policyHash, uint48 permit2Expiration)',
])

export function verifyDirect4337Receipt(
  record: Direct4337Record,
  evidence: Direct4337ReceiptEvidence,
  confirmations: bigint,
): 'CONFIRMED' | 'REVERTED' {
  const { plan, operation, userOpHash } = record
  if (plan.tokenCodeHash === undefined) assertLegacyPlan(plan)
  else assertDirect4337Plan(plan)
  if (
    operation === undefined ||
    userOpHash === undefined ||
    evidence.chainId !== plan.chainId ||
    confirmations <= 0n ||
    evidence.confirmations < confirmations ||
    evidence.status !== 'success' ||
    evidence.readback.blockHash !== evidence.blockHash
  )
    throw new Error('RECEIPT_NOT_FINAL')
  const executed = verifyExecutedUserOperation(evidence.transaction, {
    chainId: plan.chainId,
    entryPoint: plan.binding.entryPoint,
    sender: plan.executionAccount,
    nonce: plan.nonce,
    userOpHash,
    controller: plan.controller,
    factory: plan.binding.factory,
    paymaster: plan.binding.paymaster,
    calls: plan.calls.map((call, index) => ({
      ...call,
      kind:
        index === plan.calls.length - 1
          ? 'ACTIVATE'
          : index === plan.calls.length - 2
          ? 'PERMIT2_APPROVE'
          : index === 0 && plan.calls.length === 4
          ? 'ERC20_APPROVE_ZERO'
          : 'ERC20_APPROVE_PERMIT2',
    })),
  })
  if (!('ok' in executed)) throw new Error(executed.mismatch)
  // The exact raw calldata is checked as well; decoded-equivalent trailing bytes are refused.
  const expectedHash = sponsoredUserOperationHash({
    op: operation,
    paymaster: plan.binding.paymaster,
    paymasterData: record.paymasterData ?? '0x',
    entryPoint: plan.binding.entryPoint,
    chainId: plan.chainId,
  })
  if (
    expectedHash !== userOpHash ||
    operation.callData.toLowerCase() !== plan.callData.toLowerCase()
  )
    throw new Error('PERSISTED_OPERATION_CHANGED')
  const decodedEvents = evidence.logs
    .filter((log) => isAddressEqual(log.address, plan.binding.entryPoint))
    .flatMap((log) => {
      try {
        const [first, ...rest] = log.topics
        if (first === undefined) return []
        const event = decodeEventLog({
          abi: entryPoint07Abi,
          eventName: 'UserOperationEvent',
          data: log.data,
          topics: [first, ...rest],
        })
        return event.args.userOpHash === userOpHash ? [event.args] : []
      } catch {
        return []
      }
    })
  if (decodedEvents.length !== 1) throw new Error('USER_OPERATION_EVENT_MISSING')
  const event = decodedEvents[0]
  if (
    event === undefined ||
    !isAddressEqual(event.sender, plan.executionAccount) ||
    !isAddressEqual(event.paymaster, plan.binding.paymaster) ||
    event.nonce !== plan.nonce
  )
    throw new Error('USER_OPERATION_EVENT_MISMATCH')
  if (!event.success) return 'REVERTED'
  const activations = evidence.logs
    .filter((log) => isAddressEqual(log.address, plan.spender))
    .flatMap((log) => {
      try {
        const [first, ...rest] = log.topics
        return first === undefined
          ? []
          : [
              decodeEventLog({
                abi: activatedAbi,
                data: log.data,
                topics: [first, ...rest],
              }).args,
            ]
      } catch {
        return []
      }
    })
  if (
    activations.length !== 1 ||
    activations[0]?.policyHash !== plan.policyHash ||
    !isAddressEqual(activations[0].owner, plan.executionAccount) ||
    BigInt(activations[0].permit2Expiration) !== plan.permit2Expiration
  )
    throw new Error('ACTIVATION_EVENT_MISMATCH')
  const read = evidence.readback
  // Initial verification is at the activation block. Later business pulls use a separate remaining-budget view.
  if (
    !read.activated ||
    read.paused ||
    read.revoked ||
    read.policyHash !== plan.policyHash ||
    read.spentLifetime !== 0n ||
    read.erc20Allowance !== plan.approvedAmount ||
    read.permit2Amount !== plan.approvedAmount ||
    read.permit2Expiration !== plan.permit2Expiration ||
    read.permit2Nonce !== plan.permit2Nonce
  )
    throw new Error('READBACK_MISMATCH')
  return 'CONFIRMED'
}
