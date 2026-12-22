/**
 * Level 3 activation by the token holder's own EOA, delegated (EIP-7702) to AmbireAccount7702.
 * A separate plan family from Direct4337: there is no execution account — the EOA is controller,
 * executor and Policy owner, and the batch is wrapped in Ambire's `executeBySender`.
 */
import { encodeAbiParameters, getAddress, isAddressEqual, keccak256, parseAbiParameters, type Address, type Hex } from 'viem'
import { finitePositiveUint160, uint48 } from '../../amount.js'
import { ENTRY_POINT_V07 } from '../../sponsored/plan.js'
import type { CanonicalCall } from '../accountAdapter.js'
import { level3ActivationSequence } from '../direct4337Plan.js'
import { assertLevel3PolicyShape, hashLevel3PolicyStruct, type Level3Policy } from '../policy.js'
import { decodeAmbireExecuteBySender, encodeAmbireExecuteBySender } from './ambireAccount7702.js'

export interface Eoa7702Binding {
  chainId: number
  entryPoint: Address
  paymaster: Address
  paymasterSigner: Address
  permit2: Address
  /** The only delegation target sponsored; pinned by runtime code hash. */
  delegateImplementation: Address
  delegateCodeHash: Hex
}

export interface Eoa7702Plan {
  version: '6.4.2-eoa7702.r1'
  method: 'LEVEL3_EOA7702_AMBIRE'
  planId: string
  policyId: string
  chainId: number
  /** Controller, executor and Policy owner: the address that holds the tokens. */
  owner: Address
  binding: Eoa7702Binding
  entryPointCodeHash: Hex
  paymasterCodeHash: Hex
  permit2CodeHash: Hex
  spenderCodeHash: Hex
  tokenCodeHash: Hex
  currentErc20Allowance: bigint
  minActiveWindow: bigint
  spender: Address
  policy: Level3Policy
  policyHash: Hex
  approvedAmount: bigint
  permit2Expiration: bigint
  permit2Nonce: bigint
  createdAt: bigint
  expiresAt: bigint
  calls: readonly CanonicalCall[]
  callData: Hex
  planHash: Hex
}

export type Eoa7702Terms = Omit<Eoa7702Plan, 'version' | 'method' | 'policyHash' | 'calls' | 'callData' | 'planHash'>

const ZERO = '0x0000000000000000000000000000000000000000'

export function hashEoa7702Plan(plan: Omit<Eoa7702Plan, 'planHash'>): Hex {
  const b = plan.binding
  const p = plan.policy
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        'string, string, string, uint256, address, address, address, address, address, address, bytes32, bytes32, bytes32, bytes32, bytes32, bytes32, uint256, uint256, address, bytes32, uint256, uint256, uint256, uint256, uint256, bytes32, address, address, address, address',
      ),
      [
        'SyncNode.Level3.Eoa7702Ambire.r1',
        plan.planId,
        plan.policyId,
        BigInt(plan.chainId),
        plan.owner,
        b.entryPoint,
        b.paymaster,
        b.paymasterSigner,
        b.permit2,
        b.delegateImplementation,
        b.delegateCodeHash,
        plan.entryPointCodeHash,
        plan.paymasterCodeHash,
        plan.permit2CodeHash,
        plan.spenderCodeHash,
        plan.tokenCodeHash,
        plan.currentErc20Allowance,
        plan.minActiveWindow,
        plan.spender,
        plan.policyHash,
        plan.approvedAmount,
        plan.permit2Expiration,
        plan.permit2Nonce,
        plan.createdAt,
        plan.expiresAt,
        keccak256(plan.callData),
        p.token,
        p.treasury,
        p.operator,
        p.guardian,
      ],
    ),
  )
}

export function createEoa7702Plan(terms: Eoa7702Terms): Eoa7702Plan {
  const { policy, binding } = terms
  assertLevel3PolicyShape(policy)
  finitePositiveUint160(terms.approvedAmount)
  uint48(terms.permit2Expiration)
  uint48(terms.createdAt)
  uint48(terms.expiresAt)
  if (!Number.isSafeInteger(policy.expiration) || !Number.isSafeInteger(policy.version) || policy.version <= 0)
    throw new Error('INVALID_POLICY_INTEGERS')
  if (!Number.isSafeInteger(terms.chainId) || terms.chainId <= 0 || binding.chainId !== terms.chainId)
    throw new Error('CHAIN_MISMATCH')
  if (!isAddressEqual(binding.entryPoint, ENTRY_POINT_V07)) throw new Error('ENTRYPOINT_MISMATCH')
  if (!isAddressEqual(policy.owner, terms.owner)) throw new Error('OWNER_MISMATCH')
  if (!isAddressEqual(policy.permit2, binding.permit2)) throw new Error('PERMIT2_MISMATCH')
  for (const address of [
    terms.owner,
    terms.spender,
    policy.token,
    policy.permit2,
    policy.treasury,
    policy.operator,
    binding.paymaster,
    binding.paymasterSigner,
    binding.delegateImplementation,
  ]) {
    if (getAddress(address) === ZERO) throw new Error('ZERO_ADDRESS')
  }
  if (isAddressEqual(terms.spender, terms.owner) || isAddressEqual(binding.delegateImplementation, terms.owner))
    throw new Error('ROLE_COLLISION')
  if (
    terms.approvedAmount !== policy.lifetimeBudget ||
    terms.currentErc20Allowance < 0n ||
    terms.currentErc20Allowance >= 1n << 256n ||
    terms.minActiveWindow <= 0n ||
    terms.permit2Nonce < 0n ||
    terms.permit2Nonce >= 1n << 48n
  )
    throw new Error('INVALID_BOUNDS')
  if (
    terms.createdAt < 0n ||
    terms.expiresAt <= terms.createdAt ||
    terms.permit2Expiration <= terms.expiresAt + terms.minActiveWindow ||
    terms.permit2Expiration > BigInt(policy.expiration)
  )
    throw new Error('INVALID_EXPIRATION')
  for (const hash of [
    binding.delegateCodeHash,
    terms.entryPointCodeHash,
    terms.paymasterCodeHash,
    terms.permit2CodeHash,
    terms.spenderCodeHash,
    terms.tokenCodeHash,
  ]) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash) || hash === `0x${'0'.repeat(64)}`) throw new Error('MISSING_CODE_PIN')
  }
  const policyHash = hashLevel3PolicyStruct(policy)
  const calls = level3ActivationSequence({
    policy,
    spender: terms.spender,
    approvedAmount: terms.approvedAmount,
    permit2Expiration: terms.permit2Expiration,
    currentErc20Allowance: terms.currentErc20Allowance,
    policyHash,
  })
  const unsigned = {
    ...terms,
    version: '6.4.2-eoa7702.r1' as const,
    method: 'LEVEL3_EOA7702_AMBIRE' as const,
    policyHash,
    calls,
    callData: encodeAmbireExecuteBySender(calls),
  }
  return { ...unsigned, planHash: hashEoa7702Plan(unsigned) }
}

/** Rebuilds the plan from its terms; stored calls, callData or hashes are never trusted on their own. */
export function assertEoa7702Plan(plan: Eoa7702Plan): void {
  const rebuilt = createEoa7702Plan(plan)
  const decoded = decodeAmbireExecuteBySender(plan.callData)
  if (
    plan.version !== rebuilt.version ||
    plan.method !== rebuilt.method ||
    plan.policyHash !== rebuilt.policyHash ||
    plan.planHash !== rebuilt.planHash ||
    plan.callData.toLowerCase() !== rebuilt.callData.toLowerCase() ||
    decoded === null ||
    encodeAmbireExecuteBySender(plan.calls).toLowerCase() !== rebuilt.callData.toLowerCase()
  )
    throw new Error('CANONICAL_PLAN_MISMATCH')
}

export type Eoa7702CallMismatch = { code: string; index?: number }

/**
 * Compares a wallet's `callData` with the plan: byte-for-byte equality of the whole encoding, then
 * each call's target, value and data in order (the second pass only names the first difference).
 */
export function compareEoa7702CallData(plan: Eoa7702Plan, callData: Hex): Eoa7702CallMismatch | null {
  const decoded = decodeAmbireExecuteBySender(callData)
  if (decoded === null) return { code: 'CALLDATA_NOT_EXECUTE_BY_SENDER' }
  if (decoded.length !== plan.calls.length) return { code: 'CALL_COUNT' }
  for (let index = 0; index < decoded.length; index++) {
    const actual = decoded[index]
    const expected = plan.calls[index]
    if (actual === undefined || expected === undefined) return { code: 'CALL_COUNT' }
    if (getAddress(actual.to) === ZERO) return { code: 'CALL_TO_ZERO', index }
    if (actual.value !== 0n) return { code: 'ETH_VALUE', index }
    if (!isAddressEqual(actual.to, expected.to)) return { code: 'CALL_TARGET', index }
    if (actual.data.toLowerCase() !== expected.data.toLowerCase()) return { code: 'CALL_DATA', index }
  }
  return callData.toLowerCase() === plan.callData.toLowerCase() ? null : { code: 'CALLDATA_MISMATCH' }
}
