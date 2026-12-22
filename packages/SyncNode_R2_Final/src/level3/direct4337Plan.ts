/** V6.4.2 is a separate plan family from the retired EOA/7702 Phase 0 path. */
import {
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  keccak256,
  parseAbiParameters,
  type Address,
  type Hex,
} from 'viem'
import { finitePositiveUint160, uint48 } from '../amount.js'
import {
  assertControlledAccount,
  controlled4337AccountAbi,
  type ControlledAccountReads,
  type Level2Binding,
} from '../sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../sponsored/plan.js'
import type { CanonicalCall } from './accountAdapter.js'
import { buildLevel3ActivationCalls } from './activation.js'
import { assertLevel3PolicyShape, hashLevel3PolicyStruct, type Level3Policy } from './policy.js'

export interface Direct4337Plan {
  version: '6.4.2'
  method: 'LEVEL3_DIRECT4337'
  planId: string
  policyId: string
  chainId: number
  controller: Address
  /** The Policy owner and allowance owner; never the connected EOA. */
  executionAccount: Address
  binding: Level2Binding
  entryPointCodeHash: Hex
  implementationCodeHash: Hex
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
  nonce: bigint
  permit2Nonce: bigint
  createdAt: bigint
  expiresAt: bigint
  calls: readonly CanonicalCall[]
  callData: Hex
  planHash: Hex
}

export type Direct4337Terms = Omit<
  Direct4337Plan,
  'version' | 'method' | 'policyHash' | 'calls' | 'callData' | 'planHash'
>

/**
 * The activation batch the Policy owner runs: three calls, or reset-first four when its ERC-20
 * allowance to Permit2 is already non-zero. Independent of how an account wraps the batch.
 */
export function level3ActivationSequence(args: {
  policy: Level3Policy
  spender: Address
  approvedAmount: bigint
  permit2Expiration: bigint
  currentErc20Allowance: bigint
  policyHash: Hex
}): readonly CanonicalCall[] {
  const activationCalls = buildLevel3ActivationCalls({
    token: args.policy.token,
    permit2: args.policy.permit2,
    spender: args.spender,
    lifetimeBudget: args.approvedAmount,
    permit2Expiration: Number(args.permit2Expiration),
    policyHash: args.policyHash,
  })
  // The reset is part of the same approved batch, never an extra transaction.
  if (args.currentErc20Allowance === 0n) return activationCalls
  return [
    {
      to: getAddress(args.policy.token),
      value: 0n,
      data: encodeFunctionData({
        abi: [
          {
            type: 'function',
            name: 'approve',
            stateMutability: 'nonpayable',
            inputs: [{ type: 'address' }, { type: 'uint256' }],
            outputs: [{ type: 'bool' }],
          },
        ],
        functionName: 'approve',
        args: [args.policy.permit2, 0n],
      }),
    },
    ...activationCalls,
  ]
}

export function encodeDirect4337Calls(calls: readonly CanonicalCall[]): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: 'executeBatch',
    args: [
      calls.map((call) => ({
        target: call.to,
        value: call.value,
        data: call.data,
      })),
    ],
  })
}

/** All fields that determine meaning are included; no JSON number coercion of amounts or nonces. */
export function hashDirect4337Plan(plan: Omit<Direct4337Plan, 'planHash'>): Hex {
  const b = plan.binding
  const base = keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        'string, string, string, uint256, address, address, address, address, address, bytes32, address, address, address, bytes32, bytes32, bytes32, bytes32, bytes32, address, bytes32, uint256, uint256, uint256, uint256, uint256, uint256, bytes32',
      ),
      [
        'SyncNode.Level3.Direct4337.6.4.2',
        plan.planId,
        plan.policyId,
        BigInt(plan.chainId),
        plan.controller,
        plan.executionAccount,
        b.entryPoint,
        b.factory,
        b.implementation,
        b.codeHash,
        b.paymaster,
        b.paymasterSigner,
        b.permit2,
        plan.entryPointCodeHash,
        plan.implementationCodeHash,
        plan.paymasterCodeHash,
        plan.permit2CodeHash,
        plan.spenderCodeHash,
        plan.spender,
        plan.policyHash,
        plan.approvedAmount,
        plan.permit2Expiration,
        plan.nonce,
        plan.permit2Nonce,
        plan.createdAt,
        plan.expiresAt,
        keccak256(plan.callData),
      ],
    ),
  )
  return keccak256(
    encodeAbiParameters(parseAbiParameters('string,bytes32,bytes32,uint256,uint256'), [
      'SyncNode.Level3.Direct4337.6.4.2.r1',
      base,
      plan.tokenCodeHash,
      plan.currentErc20Allowance,
      plan.minActiveWindow,
    ]),
  )
}

export function createDirect4337Plan(terms: Direct4337Terms): Direct4337Plan {
  const policy = terms.policy
  assertLevel3PolicyShape(policy)
  if (policy.maxPerOperation <= 0n || policy.maxPerDay <= 0n || policy.lifetimeBudget <= 0n)
    throw new Error('INVALID_POLICY_BOUNDS')
  finitePositiveUint160(terms.approvedAmount)
  uint48(terms.permit2Expiration)
  if (
    terms.currentErc20Allowance < 0n ||
    terms.currentErc20Allowance >= 1n << 256n ||
    terms.minActiveWindow <= 0n
  )
    throw new Error('INVALID_READINESS_TERMS')
  uint48(terms.createdAt)
  uint48(terms.expiresAt)
  if (
    !Number.isSafeInteger(policy.expiration) ||
    !Number.isSafeInteger(policy.version) ||
    policy.version <= 0
  )
    throw new Error('Invalid policy integers')
  if (
    !Number.isSafeInteger(terms.chainId) ||
    terms.chainId <= 0 ||
    terms.binding.chainId !== terms.chainId
  )
    throw new Error('CHAIN_MISMATCH')
  if (!isAddressEqual(terms.binding.entryPoint, ENTRY_POINT_V07))
    throw new Error('ENTRYPOINT_MISMATCH')
  if (
    !isAddressEqual(policy.owner, terms.executionAccount) ||
    isAddressEqual(terms.controller, terms.executionAccount)
  )
    throw new Error('OWNER_CONTROLLER_MISMATCH')
  if (!isAddressEqual(policy.permit2, terms.binding.permit2)) throw new Error('PERMIT2_MISMATCH')
  for (const address of [
    terms.controller,
    terms.executionAccount,
    terms.spender,
    policy.owner,
    policy.token,
    policy.permit2,
    policy.treasury,
    policy.operator,
    ...[
      terms.binding.entryPoint,
      terms.binding.factory,
      terms.binding.implementation,
      terms.binding.paymaster,
      terms.binding.paymasterSigner,
    ],
  ]) {
    if (getAddress(address) === '0x0000000000000000000000000000000000000000')
      throw new Error('ZERO_ADDRESS')
  }
  if (
    terms.approvedAmount !== policy.lifetimeBudget ||
    terms.nonce < 0n ||
    terms.nonce >= 1n << 64n ||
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
    terms.entryPointCodeHash,
    terms.implementationCodeHash,
    terms.paymasterCodeHash,
    terms.permit2CodeHash,
    terms.spenderCodeHash,
    terms.tokenCodeHash,
  ]) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash) || hash === `0x${'0'.repeat(64)}`)
      throw new Error('MISSING_CODE_PIN')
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
    version: '6.4.2' as const,
    method: 'LEVEL3_DIRECT4337' as const,
    policyHash,
    calls,
    callData: encodeDirect4337Calls(calls),
  }
  return { ...unsigned, planHash: hashDirect4337Plan(unsigned) }
}

/** Rebuild from policy terms as well as checking the hash: caller-supplied calls are never trusted. */
export function assertDirect4337Plan(plan: Direct4337Plan): void {
  const rebuilt = createDirect4337Plan(plan)
  if (
    plan.version !== rebuilt.version ||
    plan.method !== rebuilt.method ||
    plan.policyHash !== rebuilt.policyHash ||
    plan.planHash !== rebuilt.planHash ||
    plan.callData.toLowerCase() !== rebuilt.callData.toLowerCase() ||
    encodeDirect4337Calls(plan.calls).toLowerCase() !== rebuilt.callData.toLowerCase()
  )
    throw new Error('CANONICAL_PLAN_MISMATCH')
}

export interface Direct4337ExpiryProof {
  chainId: number
  account: Address
  entryPoint: Address
  nonce: bigint
  timestamp: bigint
  blockHash: Hex
}

export interface Direct4337Reads extends ControlledAccountReads {
  chainId(): Promise<number>
  isTokenAllowed(chainId: number, token: Address, runtimeCodeHash: Hex): Promise<boolean>
  /** Independent finalized-block proof; failure to obtain it must keep the reservation. */
  expiryProof(plan: Direct4337Plan): Promise<Direct4337ExpiryProof>
  nonce(account: Address): Promise<bigint>
  /** Reads all immutables, factory implementation, paymaster signer, stake and deposit afresh. */
  verifiedBinding(): Promise<Level2Binding>
  policy(spender: Address): Promise<{
    hash: Hex
    activated: boolean
    paused: boolean
    revoked: boolean
  }>
  allowances(plan: Direct4337Plan): Promise<{
    erc20: bigint
    amount: bigint
    expiration: bigint
    nonce: bigint
  }>
  timestamp(): Promise<bigint>
}

export async function assertDirect4337Ready(
  plan: Direct4337Plan,
  reads: Direct4337Reads,
): Promise<void> {
  assertDirect4337Plan(plan)
  if ((await reads.chainId()) !== plan.chainId) throw new Error('CHAIN_MISMATCH')
  const now = await reads.timestamp()
  if (now < plan.createdAt || now >= plan.expiresAt) throw new Error('PLAN_EXPIRED')
  const verified = await reads.verifiedBinding()
  for (const field of [
    'entryPoint',
    'factory',
    'implementation',
    'paymaster',
    'paymasterSigner',
    'permit2',
  ] as const) {
    if (!isAddressEqual(verified[field], plan.binding[field])) throw new Error('BINDING_MISMATCH')
  }
  if (verified.chainId !== plan.chainId || verified.codeHash !== plan.binding.codeHash)
    throw new Error('BINDING_MISMATCH')
  await assertControlledAccount({
    binding: verified,
    sender: plan.executionAccount,
    controller: plan.controller,
    deployment: undefined,
    reads,
  })
  for (const [address, expected] of [
    [verified.entryPoint, plan.entryPointCodeHash],
    [verified.implementation, plan.implementationCodeHash],
    [verified.paymaster, plan.paymasterCodeHash],
    [verified.permit2, plan.permit2CodeHash],
    [plan.spender, plan.spenderCodeHash],
    [plan.policy.token, plan.tokenCodeHash],
  ] as const) {
    const code = await reads.getCode(getAddress(address))
    if (!code || code === '0x' || keccak256(code) !== expected)
      throw new Error('CODE_HASH_MISMATCH')
  }
  if (!(await reads.isTokenAllowed(plan.chainId, plan.policy.token, plan.tokenCodeHash)))
    throw new Error('TOKEN_NOT_ALLOWLISTED')
  if ((await reads.nonce(plan.executionAccount)) !== plan.nonce) throw new Error('NONCE_CHANGED')
  const policy = await reads.policy(plan.spender)
  if (policy.hash !== plan.policyHash || policy.activated || policy.paused || policy.revoked)
    throw new Error('POLICY_NOT_READY')
  const allowance = await reads.allowances(plan)
  if (allowance.nonce !== plan.permit2Nonce) throw new Error('PERMIT2_NONCE_CHANGED')
  if (allowance.erc20 !== plan.currentErc20Allowance) throw new Error('ERC20_ALLOWANCE_CHANGED')
}
