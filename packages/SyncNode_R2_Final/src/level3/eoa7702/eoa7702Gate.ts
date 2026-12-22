import { getAddress, isAddress, isAddressEqual, keccak256, recoverMessageAddress, toHex, type Address, type Hex } from 'viem'
import { z } from 'zod'
import { sponsoredUserOperationHash } from '../../sponsored/executionEvidence.js'
import { ENTRY_POINT_V07 } from '../../sponsored/plan.js'
import {
  STUB_SIGNATURE,
  encodeSponsorPaymasterData,
  maxUserOperationCost,
  parseUserOperation,
  signableUserOperation,
  sponsorPaymasterHash,
  type SignableUserOperation,
  type UserOperation,
} from '../../sponsored/userOperation.js'
import { operationFingerprint } from '../direct4337.js'
import { classifyEoa7702Code, implementationCodeMatches } from './ambireAccount7702.js'
import { parseEoa7702Authorization, verifyEoa7702Authorization, type Eoa7702Authorization } from './authorization.js'
import { compareEoa7702CallData, type Eoa7702Binding } from './eoa7702Plan.js'
import type { Eoa7702Record, PostgresEoa7702Store } from './eoa7702Store.js'
import { findAdmittedToken, verifyAdmittedTokenOnChain, type Eoa7702AdmittedToken } from './tokenAdmission.js'

export interface Eoa7702GateChain {
  latestBlock(): Promise<{ timestamp: bigint }>
  baseFeePerGas(): Promise<bigint>
  getCode(address: Address): Promise<Hex | undefined>
  /** `eth_getTransactionCount(address, "pending")`. */
  pendingNonce(address: Address): Promise<number>
  /** `EntryPoint.getNonce(sender, key)`. */
  entryPointNonce(sender: Address, key: bigint): Promise<bigint>
  getStorageAt(address: Address, slot: Hex): Promise<Hex | undefined>
}

export interface Eoa7702GateLimits {
  /** Window of a sponsor signature from plan creation, capped at the plan's expiry. */
  validitySeconds: number
  paymasterVerificationGasLimit: bigint
  maxStubsPerPlan: number
  maxOpCostWei: bigint
  maxPriorityFeeWei: bigint
  baseFeeMultiplier: bigint
  maxPreVerificationGas: bigint
  maxOpGas: bigint
  /** Paymaster requests per sender per minute. */
  ratePerMinute: number
}

/** Hard ceiling of the first-upgrade exception; the exception exists for Sepolia only. */
export const EOA7702_FIRST_UPGRADE_PVG_CEILING = 500_000n
const SEPOLIA_CHAIN_ID = 11_155_111

/**
 * Sepolia T1 test exception: accepts a wallet bundler's not-yet-explained preVerificationGas premium
 * on one owner's first upgrade. Not a production default. Applies only to that owner's plan for the
 * pinned Policy and Spender, while the EOA is undelegated and carries a verified authorization; the
 * store lets each owner claim it once, ever.
 */
export interface Eoa7702FirstUpgradePvgException {
  owner: Address
  policyHash: Hex
  spender: Address
  maxPreVerificationGas: bigint
}

export interface Eoa7702GateDeps {
  chainId: number
  policyId: string
  binding: Eoa7702Binding
  /** Lower-case addresses; only these EOAs are sponsored. Must not be empty. */
  allowedSenders: ReadonlySet<string>
  /** D6 option A: only these tokens (chain, address, runtime code hash, proxy pins) are sponsored. */
  tokens: readonly Eoa7702AdmittedToken[]
  store: Pick<PostgresEoa7702Store, 'get' | 'reserve' | 'cas'>
  chain: Eoa7702GateChain
  /** EIP-191 signature of the paymaster hash by the shared paymaster's `verifyingSigner` key. */
  signPaymasterHash(hash: Hex): Promise<Hex>
  limits: Eoa7702GateLimits
  firstUpgradePvgException?: Eoa7702FirstUpgradePvgException
  /** ERC-7677 `sponsor.name` shown by wallets; must state the real mode (e.g. dry-run vs real sponsorship). */
  sponsorName?: string
  nowMs(): number
  /** Sanitized metadata only: never keys, URLs or raw error text. */
  log(event: Record<string, unknown>): void
}

export interface Eoa7702GateResponse {
  status: number
  body: unknown
}

const STUB = 'pm_getPaymasterStubData'
const FINAL = 'pm_getPaymasterData'
const PAYMASTER_POST_OP_GAS_LIMIT = 0n

const rpcRequest = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  params: z.array(z.unknown()).max(4),
})

const clientContext = z
  .object({
    planId: z.string().uuid(),
    /** Handed only to the session that created the plan; the id alone must not spend its stubs or its one reservation. */
    planToken: z.string().min(16).max(256),
    planHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
  })
  .passthrough()

export class Eoa7702GateRefusal extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'Eoa7702GateRefusal'
  }
}

function refuse(code: string): never {
  throw new Eoa7702GateRefusal(code)
}

function rpcError(id: number | string | null, reason: string): Eoa7702GateResponse {
  return { status: 200, body: { jsonrpc: '2.0', id, error: { code: -32602, message: reason, data: { reason } } } }
}

/**
 * Every gas / fee limit the final request breaks, in the gate's refusal order. `baseFeePerGas = null`
 * checks only the base-fee-independent limits. Pure: the gate refuses on the first code; diagnostics
 * report all of them.
 */
export function eoa7702GasLimitRefusals(op: SignableUserOperation, limits: Eoa7702GateLimits, baseFeePerGas: bigint | null): string[] {
  const codes: string[] = []
  if (op.paymasterVerificationGasLimit !== limits.paymasterVerificationGasLimit || op.paymasterPostOpGasLimit !== PAYMASTER_POST_OP_GAS_LIMIT)
    codes.push('PAYMASTER_GAS_MISMATCH')
  if (op.preVerificationGas > limits.maxPreVerificationGas) codes.push('PRE_VERIFICATION_GAS_TOO_HIGH')
  const gas = op.preVerificationGas + op.verificationGasLimit + op.callGasLimit + op.paymasterVerificationGasLimit + op.paymasterPostOpGasLimit
  if (gas > limits.maxOpGas) codes.push('OP_GAS_TOO_HIGH')
  if (op.maxPriorityFeePerGas > limits.maxPriorityFeeWei) codes.push('PRIORITY_FEE_TOO_HIGH')
  if (baseFeePerGas === null) return codes
  if (op.maxFeePerGas > baseFeePerGas * limits.baseFeeMultiplier + op.maxPriorityFeePerGas) codes.push('MAX_FEE_TOO_HIGH')
  if (maxUserOperationCost(op) > limits.maxOpCostWei) codes.push('OP_COST_TOO_HIGH')
  return codes
}

function rpcResult(id: number | string, result: unknown): Eoa7702GateResponse {
  return { status: 200, body: { jsonrpc: '2.0', id, result } }
}

function sameChain(value: unknown, chainId: number): boolean {
  return typeof value === 'string' && /^0x[0-9a-fA-F]+$/.test(value) && BigInt(value) === BigInt(chainId)
}

function sameBinding(left: Eoa7702Binding, right: Eoa7702Binding): boolean {
  return (
    left.chainId === right.chainId &&
    isAddressEqual(left.entryPoint, right.entryPoint) &&
    isAddressEqual(left.paymaster, right.paymaster) &&
    isAddressEqual(left.paymasterSigner, right.paymasterSigner) &&
    isAddressEqual(left.permit2, right.permit2) &&
    isAddressEqual(left.delegateImplementation, right.delegateImplementation) &&
    left.delegateCodeHash.toLowerCase() === right.delegateCodeHash.toLowerCase()
  )
}

function sameAuthorization(left: Eoa7702Authorization | undefined, right: Eoa7702Authorization | null): boolean {
  if (left === undefined || right === null) return left === undefined && right === null
  return (
    isAddressEqual(left.address, right.address) &&
    left.chainId === right.chainId &&
    left.nonce === right.nonce &&
    left.r.toLowerCase() === right.r.toLowerCase() &&
    left.s.toLowerCase() === right.s.toLowerCase() &&
    left.yParity === right.yParity
  )
}

interface Validated {
  record: Eoa7702Record
  userOp: UserOperation
  delegation: 'UNDELEGATED' | 'AMBIRE_DELEGATED'
  authorization: Eoa7702Authorization | null
  now: bigint
}

/**
 * ERC-7677 paymaster for the EOA path: sponsors exactly the issued plan's batch, executed by the
 * plan owner's own EOA delegated to the pinned AmbireAccount7702. Two stages, as Level 2: the stub
 * never carries a valid signature; the final request reserves before signing and never releases a
 * reservation because signing or persisting failed (the same request recovers it).
 */
export function createEoa7702Gate(deps: Eoa7702GateDeps) {
  if (deps.allowedSenders.size === 0) throw new Error('ALLOWED_SENDERS_REQUIRED')
  if (deps.tokens.length === 0) throw new Error('ADMITTED_TOKENS_REQUIRED')
  if (deps.chainId !== deps.binding.chainId || !isAddressEqual(deps.binding.entryPoint, ENTRY_POINT_V07))
    throw new Error('GATE_BINDING_INVALID')
  if (deps.sponsorName !== undefined && (deps.sponsorName.trim().length === 0 || deps.sponsorName.length > 80)) throw new Error('SPONSOR_NAME_INVALID')
  const exception = deps.firstUpgradePvgException
  if (exception !== undefined) {
    if (deps.chainId !== SEPOLIA_CHAIN_ID) throw new Error('PVG_EXCEPTION_SEPOLIA_ONLY')
    if (!deps.allowedSenders.has(exception.owner.toLowerCase())) throw new Error('PVG_EXCEPTION_OWNER_NOT_ALLOWED')
    if (exception.maxPreVerificationGas <= deps.limits.maxPreVerificationGas || exception.maxPreVerificationGas > EOA7702_FIRST_UPGRADE_PVG_CEILING)
      throw new Error('PVG_EXCEPTION_LIMIT_INVALID')
  }
  const sponsor = deps.sponsorName === undefined ? {} : { sponsor: { name: deps.sponsorName } }
  const hits = new Map<string, { windowStart: number; count: number }>()
  const stubs = new Map<string, number>()

  function rateLimited(sender: Address): boolean {
    const now = deps.nowMs()
    const key = sender.toLowerCase()
    const current = hits.get(key)
    if (current === undefined || now - current.windowStart >= 60_000) {
      hits.set(key, { windowStart: now, count: 1 })
      return false
    }
    current.count += 1
    return current.count > deps.limits.ratePerMinute
  }

  async function validate(params: readonly unknown[]): Promise<Validated> {
    const [rawUserOp, entryPoint, chainIdHex, context] = params
    if (!sameChain(chainIdHex, deps.chainId)) refuse('CHAIN_MISMATCH')
    if (typeof entryPoint !== 'string' || !isAddress(entryPoint, { strict: false }) || !isAddressEqual(entryPoint, ENTRY_POINT_V07))
      refuse('ENTRYPOINT_UNSUPPORTED')
    if (typeof rawUserOp !== 'object' || rawUserOp === null || Array.isArray(rawUserOp)) refuse('MALFORMED_USER_OPERATION')
    const { eip7702Auth: rawAuthorization, ...rest }: Record<string, unknown> = { ...rawUserOp }
    const parsed = parseUserOperation(rest)
    if (!parsed.ok) refuse(parsed.code)
    const userOp = parsed.userOp
    if (!deps.allowedSenders.has(userOp.sender.toLowerCase())) refuse('SENDER_NOT_ALLOWED')
    if (rateLimited(userOp.sender)) refuse('RATE_LIMITED')
    const ctx = clientContext.safeParse(context)
    if (!ctx.success) refuse('PLAN_CONTEXT_REQUIRED')

    let record: Eoa7702Record
    try {
      record = await deps.store.get(ctx.data.planId)
    } catch {
      refuse('PLAN_NOT_FOUND')
    }
    const plan = record.plan
    if (keccak256(toHex(ctx.data.planToken)).toLowerCase() !== record.planTokenHash.toLowerCase()) refuse('PLAN_TOKEN_MISMATCH')
    if (ctx.data.planHash !== undefined && ctx.data.planHash.toLowerCase() !== plan.planHash.toLowerCase()) refuse('PLAN_HASH_MISMATCH')
    if (plan.policyId !== deps.policyId || plan.chainId !== deps.chainId || !sameBinding(plan.binding, deps.binding))
      refuse('PLAN_NOT_SPONSORABLE')
    const token = findAdmittedToken(deps.tokens, deps.chainId, plan.policy.token)
    if (token === null) refuse('TOKEN_NOT_ADMITTED')
    if (plan.tokenCodeHash.toLowerCase() !== token.runtimeCodeHash.toLowerCase()) refuse('TOKEN_CODE_MISMATCH')
    const tokenCheck = await verifyAdmittedTokenOnChain(token, deps.chain)
    if (!tokenCheck.ok) refuse(tokenCheck.code)
    if (!isAddressEqual(userOp.sender, plan.owner)) refuse('SENDER_MISMATCH')
    if (userOp.deployment !== undefined) refuse('FACTORY_NOT_ALLOWED')
    if (userOp.paymaster !== undefined && !isAddressEqual(userOp.paymaster, plan.binding.paymaster)) refuse('PAYMASTER_MISMATCH')
    const latest = await deps.chain.latestBlock()
    if (latest.timestamp > plan.expiresAt) refuse('PLAN_EXPIRED')
    const mismatch = compareEoa7702CallData(plan, userOp.callData)
    if (mismatch !== null) refuse(mismatch.index === undefined ? mismatch.code : `${mismatch.code}:${mismatch.index}`)

    const delegation = classifyEoa7702Code(await deps.chain.getCode(userOp.sender), plan.binding.delegateImplementation)
    if (delegation.kind === 'FOREIGN') refuse('DELEGATION_FOREIGN')
    if (!implementationCodeMatches(await deps.chain.getCode(plan.binding.delegateImplementation), plan.binding.delegateCodeHash))
      refuse('DELEGATE_CODE_MISMATCH')
    if (!implementationCodeMatches(await deps.chain.getCode(plan.spender), plan.spenderCodeHash)) refuse('SPENDER_CODE_MISMATCH')
    const key = userOp.nonce >> 64n
    if ((await deps.chain.entryPointNonce(userOp.sender, key)) !== userOp.nonce) refuse('NONCE_MISMATCH')

    let authorization: Eoa7702Authorization | null = null
    if (rawAuthorization !== undefined && rawAuthorization !== null) {
      const parsedAuthorization = parseEoa7702Authorization(rawAuthorization)
      if (!parsedAuthorization.ok) refuse(parsedAuthorization.code)
      const check = await verifyEoa7702Authorization({
        authorization: parsedAuthorization.authorization,
        sender: userOp.sender,
        implementation: plan.binding.delegateImplementation,
        chainId: deps.chainId,
        pendingNonce: await deps.chain.pendingNonce(userOp.sender),
      })
      if (!check.ok) refuse(check.code)
      authorization = parsedAuthorization.authorization
    }
    return { record, userOp, delegation: delegation.kind, authorization, now: latest.timestamp }
  }

  function validUntilOf(v: Validated): bigint {
    const until = v.record.plan.createdAt + BigInt(deps.limits.validitySeconds)
    return until < v.record.plan.expiresAt ? until : v.record.plan.expiresAt
  }

  async function stub(id: number | string, v: Validated): Promise<Eoa7702GateResponse> {
    if (v.record.state !== 'ISSUED') refuse(`PLAN_STATE:${v.record.state}`)
    const served = (stubs.get(v.record.plan.planId) ?? 0) + 1
    if (served > deps.limits.maxStubsPerPlan) refuse('STUB_LIMIT')
    stubs.set(v.record.plan.planId, served)
    return rpcResult(id, {
      paymaster: getAddress(v.record.plan.binding.paymaster),
      paymasterData: encodeSponsorPaymasterData({ validUntil: Number(validUntilOf(v)), validAfter: 0, signature: STUB_SIGNATURE }),
      paymasterVerificationGasLimit: toHex(deps.limits.paymasterVerificationGasLimit),
      paymasterPostOpGasLimit: toHex(PAYMASTER_POST_OP_GAS_LIMIT),
      ...sponsor,
      isFinal: false,
    })
  }

  /**
   * Whether this final request may use the first-upgrade preVerificationGas exception: a fresh claim
   * (no reservation yet, undelegated, verified authorization) or the retry of the claimed operation.
   */
  function usesPvgException(v: Validated, op: SignableUserOperation): boolean {
    if (exception === undefined || op.preVerificationGas <= deps.limits.maxPreVerificationGas) return false
    const plan = v.record.plan
    if (
      !isAddressEqual(plan.owner, exception.owner) ||
      !isAddressEqual(plan.spender, exception.spender) ||
      plan.policyHash.toLowerCase() !== exception.policyHash.toLowerCase()
    )
      return false
    const reserved = v.record.operation
    if (reserved === undefined) return v.delegation === 'UNDELEGATED' && v.authorization !== null
    return v.record.preVerificationGasException === true && operationFingerprint(reserved) === operationFingerprint(op)
  }

  async function checkLimits(op: SignableUserOperation, limits: Eoa7702GateLimits): Promise<bigint> {
    const shape = eoa7702GasLimitRefusals(op, limits, null)
    if (shape.length > 0) refuse(shape[0] ?? 'OP_GAS_TOO_HIGH')
    let baseFee: bigint
    try {
      baseFee = await deps.chain.baseFeePerGas()
    } catch {
      refuse('BASE_FEE_UNAVAILABLE')
    }
    const priced = eoa7702GasLimitRefusals(op, limits, baseFee)
    if (priced.length > 0) refuse(priced[0] ?? 'OP_COST_TOO_HIGH')
    return maxUserOperationCost(op)
  }

  function paymasterResult(id: number | string, record: Eoa7702Record): Eoa7702GateResponse {
    const op = record.operation
    if (op === undefined || record.paymasterData === undefined) refuse('SPONSORSHIP_MISSING')
    return rpcResult(id, {
      paymaster: getAddress(record.plan.binding.paymaster),
      paymasterData: record.paymasterData,
      paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit),
      paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit),
      ...sponsor,
    })
  }

  /** Signs the reserved bytes with the reservation's own window; deterministic, so a retry recovers it. */
  async function finish(id: number | string, record: Eoa7702Record): Promise<Eoa7702GateResponse> {
    const op = record.operation
    const validUntil = record.validUntil
    if (op === undefined || validUntil === undefined) refuse('RESERVED_OPERATION_MISSING')
    const plan = record.plan
    const hash = sponsorPaymasterHash({ op, chainId: plan.chainId, paymaster: plan.binding.paymaster, validUntil: Number(validUntil), validAfter: 0 })
    let signature: Hex
    try {
      signature = await deps.signPaymasterHash(hash)
    } catch {
      deps.log({ event: 'level3-eoa7702-sign-deferred', planId: plan.planId, code: 'SIGNER_UNAVAILABLE' })
      refuse('SPONSOR_SIGNING_PENDING_RECOVERY')
    }
    if (signature.length !== 132 || !isAddressEqual(await recoverMessageAddress({ message: { raw: hash }, signature }), plan.binding.paymasterSigner)) {
      deps.log({ event: 'level3-eoa7702-sign-deferred', planId: plan.planId, code: 'SPONSOR_SIGNATURE_MISMATCH' })
      refuse('SPONSOR_SIGNING_PENDING_RECOVERY')
    }
    const paymasterData = encodeSponsorPaymasterData({ validUntil: Number(validUntil), validAfter: 0, signature })
    const userOpHash = sponsoredUserOperationHash({ op, paymaster: plan.binding.paymaster, paymasterData, entryPoint: plan.binding.entryPoint, chainId: plan.chainId })
    let sponsored: Eoa7702Record
    try {
      sponsored = await deps.store.cas(plan.planId, ['RESERVED'], { state: 'SPONSORED', paymasterData, userOpHash })
    } catch {
      // A concurrent identical request may have persisted the same deterministic signature first.
      const settled = await deps.store.get(plan.planId).catch(() => null)
      if (settled?.paymasterData !== undefined && settled.userOpHash?.toLowerCase() === userOpHash.toLowerCase()) return paymasterResult(id, settled)
      deps.log({ event: 'level3-eoa7702-sign-deferred', planId: plan.planId, code: 'PERSIST_FAILED' })
      refuse('SPONSOR_SIGNING_PENDING_RECOVERY')
    }
    deps.log({ event: 'level3-eoa7702-sponsored', planId: plan.planId, userOpHash, delegation: sponsored.delegationAtReserve })
    return paymasterResult(id, sponsored)
  }

  /** An identical request returns the persisted reservation; any change is refused. */
  async function replay(id: number | string, current: Eoa7702Record, op: SignableUserOperation, authorization: Eoa7702Authorization | null) {
    const reserved = current.operation
    if (reserved === undefined) refuse('RESERVED_OPERATION_MISSING')
    if (operationFingerprint(reserved) !== operationFingerprint(op) || !sameAuthorization(current.authorization, authorization))
      refuse('RESERVATION_CONFLICT')
    if (current.paymasterData !== undefined) return paymasterResult(id, current)
    if (current.state !== 'RESERVED') refuse(`PLAN_STATE:${current.state}`)
    return finish(id, current)
  }

  async function final(id: number | string, v: Validated): Promise<Eoa7702GateResponse> {
    const op = signableUserOperation(v.userOp)
    if (op === null) refuse('GAS_FIELDS_REQUIRED')
    const pvgException = usesPvgException(v, op)
    const limits =
      pvgException && exception !== undefined ? { ...deps.limits, maxPreVerificationGas: exception.maxPreVerificationGas } : deps.limits
    const cost = await checkLimits(op, limits)
    if (v.delegation === 'UNDELEGATED' && v.authorization === null) {
      deps.log({ event: 'level3-eoa7702-adapter-incompatible', planId: v.record.plan.planId, code: 'AUTHORIZATION_REQUIRED' })
      refuse('AUTHORIZATION_REQUIRED')
    }
    const current = v.record
    if (current.operation !== undefined) return replay(id, current, op, v.authorization)
    if (current.state !== 'ISSUED') refuse(`PLAN_STATE:${current.state}`)
    const validUntil = validUntilOf(v)
    if (validUntil <= v.now) refuse('PLAN_EXPIRED')
    let reserved: Eoa7702Record
    try {
      reserved = await deps.store.reserve({
        planId: current.plan.planId,
        planHash: current.plan.planHash,
        operation: op,
        cost,
        validUntil,
        delegation: v.delegation,
        authorization: v.authorization,
        preVerificationGasException: pvgException,
      })
    } catch (error) {
      const code = error instanceof Error && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message) ? error.message : 'RESERVATION_FAILED'
      if (code === 'RESERVATION_CONFLICT') {
        const settled = await deps.store.get(current.plan.planId).catch(() => null)
        if (settled?.operation !== undefined) return replay(id, settled, op, v.authorization)
      }
      refuse(code)
    }
    if (pvgException)
      deps.log({
        event: 'level3-eoa7702-pvg-exception-claimed',
        planId: current.plan.planId,
        preVerificationGas: op.preVerificationGas.toString(),
        limit: limits.maxPreVerificationGas.toString(),
      })
    return finish(id, reserved)
  }

  return async function handle(body: unknown): Promise<Eoa7702GateResponse> {
    const parsed = rpcRequest.safeParse(body)
    if (!parsed.success) return { status: 400, body: { error: 'Invalid JSON-RPC request' } }
    const request = parsed.data
    if (request.method !== STUB && request.method !== FINAL) return rpcError(request.id, 'METHOD_NOT_ALLOWED')
    try {
      const validated = await validate(request.params)
      return request.method === STUB ? await stub(request.id, validated) : await final(request.id, validated)
    } catch (error) {
      if (!(error instanceof Eoa7702GateRefusal)) throw error
      deps.log({ event: 'level3-eoa7702-refused', method: request.method, code: error.code })
      return rpcError(request.id, error.code)
    }
  }
}

export type Eoa7702Gate = ReturnType<typeof createEoa7702Gate>
