import type {
  Level3DirectCall,
  Level3DirectOperation,
  Level3DirectPlan,
  Level3DirectPolicy,
  Level3DirectRecord,
} from 'features/SyncNodeLevel3/direct/level3DirectApi'
import { level3PolicyHash } from 'features/SyncNodeLevel3/direct/level3DirectPlanCheck'
import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountExecuteBatch,
  syncNodeUserOperationHash,
} from 'features/SyncNodePermit2/controlled4337Account'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { encodeFunctionData, getAddress, parseAbi, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

export const LEVEL3_FIXTURE_CONTROLLER_ACCOUNT = privateKeyToAccount(
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
)
export const LEVEL3_FIXTURE_CONTROLLER = LEVEL3_FIXTURE_CONTROLLER_ACCOUNT.address
export const LEVEL3_FIXTURE_CHAIN_ID = UniverseChainId.Sepolia
export const LEVEL3_FIXTURE_ACCOUNT = getAddress('0x1111111111111111111111111111111111111111')
const LEVEL3_FIXTURE_TOKEN = getAddress('0x2222222222222222222222222222222222222222')
export const LEVEL3_FIXTURE_SPENDER = getAddress('0x3333333333333333333333333333333333333333')
const LEVEL3_FIXTURE_PAYMASTER = getAddress('0x4444444444444444444444444444444444444444')
const LEVEL3_FIXTURE_PERMIT2 = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
const TREASURY = getAddress('0x5555555555555555555555555555555555555555')
const OPERATOR = getAddress('0x6666666666666666666666666666666666666666')
const GUARDIAN = getAddress('0x7777777777777777777777777777777777777777')

const erc20Abi = parseAbi(['function approve(address spender,uint256 amount) returns (bool)'])
const permit2Abi = parseAbi([
  'function approve(address token,address spender,uint160 amount,uint48 expiration)',
])
const activateAbi = parseAbi(['function activateByOwner(bytes32 expectedPolicyHash)'])

function createLevel3DirectPolicy(overrides: Partial<Level3DirectPolicy> = {}): Level3DirectPolicy {
  return {
    owner: LEVEL3_FIXTURE_ACCOUNT,
    token: LEVEL3_FIXTURE_TOKEN,
    permit2: LEVEL3_FIXTURE_PERMIT2,
    treasury: TREASURY,
    operator: OPERATOR,
    guardian: GUARDIAN,
    maxPerOperation: 100_000_000n,
    maxPerDay: 300_000_000n,
    lifetimeBudget: 1_000_000_000n,
    expiration: 1_900_000_000,
    mode: 'STANDING',
    permittedOperations: `0x${'00'.repeat(31)}01`,
    version: 1,
    ...overrides,
  }
}

export function level3DirectCalls(input: {
  policy: Level3DirectPolicy
  spender: Level3DirectPlan['spender']
  approvedAmount: bigint
  permit2Expiration: bigint
  policyHash: Hex
  reset: boolean
}): Level3DirectCall[] {
  const { policy } = input
  const calls: Level3DirectCall[] = [
    {
      to: policy.token,
      value: 0n,
      data: encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [policy.permit2, input.approvedAmount],
      }),
    },
    {
      to: policy.permit2,
      value: 0n,
      data: encodeFunctionData({
        abi: permit2Abi,
        functionName: 'approve',
        args: [policy.token, input.spender, input.approvedAmount, Number(input.permit2Expiration)],
      }),
    },
    {
      to: input.spender,
      value: 0n,
      data: encodeFunctionData({
        abi: activateAbi,
        functionName: 'activateByOwner',
        args: [input.policyHash],
      }),
    },
  ]
  if (input.reset) {
    calls.unshift({
      to: policy.token,
      value: 0n,
      data: encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [policy.permit2, 0n],
      }),
    })
  }
  return calls
}

/** A consistent plan as SyncNode issues it; `reset` gives the four-call (existing allowance) variant. */
export function createLevel3DirectPlan(options: { reset?: boolean } = {}): Level3DirectPlan {
  const policy = createLevel3DirectPolicy()
  const policyHash = level3PolicyHash(policy)
  const approvedAmount = policy.lifetimeBudget
  const permit2Expiration = BigInt(policy.expiration)
  const reset = options.reset ?? false
  const calls = level3DirectCalls({
    policy,
    spender: LEVEL3_FIXTURE_SPENDER,
    approvedAmount,
    permit2Expiration,
    policyHash,
    reset,
  })
  return {
    planId: '7b0b6f0e-4a8a-4d43-9b7e-0c1f0b9f6a01',
    planHash: `0x${'a1'.repeat(32)}`,
    chainId: LEVEL3_FIXTURE_CHAIN_ID,
    controller: LEVEL3_FIXTURE_CONTROLLER,
    executionAccount: LEVEL3_FIXTURE_ACCOUNT,
    entryPoint: SYNCNODE_ENTRY_POINT_V07,
    paymaster: LEVEL3_FIXTURE_PAYMASTER,
    spender: LEVEL3_FIXTURE_SPENDER,
    policy,
    policyHash,
    approvedAmount,
    permit2Expiration,
    currentErc20Allowance: reset ? 5n : 0n,
    nonce: 7n,
    expiresAt: 1_800_000_900,
    calls,
    callData: controlledAccountExecuteBatch(calls),
  }
}

function createLevel3DirectOperation(plan: Level3DirectPlan): Level3DirectOperation {
  return {
    deploysAccount: false,
    sender: plan.executionAccount,
    nonce: plan.nonce,
    callData: plan.callData,
    callGasLimit: 300_000n,
    verificationGasLimit: 120_000n,
    preVerificationGas: 60_000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymasterVerificationGasLimit: 80_000n,
    paymasterPostOpGasLimit: 0n,
  }
}

/** The /prepare answer: operation, paymaster data and the userOpHash they produce. */
export function createSponsoredLevel3DirectRecord(
  plan: Level3DirectPlan = createLevel3DirectPlan(),
): Level3DirectRecord {
  const operation = createLevel3DirectOperation(plan)
  const paymasterData: Hex = `0x${'00'.repeat(12)}${'cd'.repeat(65)}`
  const { deploysAccount: _deploysAccount, ...fields } = operation
  const userOpHash = syncNodeUserOperationHash(
    { ...fields, paymaster: plan.paymaster, paymasterData, signature: '0x' },
    plan.chainId,
  )
  return {
    state: 'SPONSORED',
    plan,
    operation,
    paymasterData,
    userOpHash,
    validUntil: 1_800_000_090,
  }
}

/** The wire shape: bigints as decimal strings, the plan's paymaster/entry point under `binding`. */
export function toLevel3DirectWire(record: Level3DirectRecord): unknown {
  const { plan, operation, ...rest } = record
  const { entryPoint, paymaster, ...planFields } = plan
  const wire = {
    ...rest,
    plan: {
      ...planFields,
      version: '6.4.2',
      method: 'LEVEL3_DIRECT4337',
      binding: { entryPoint, paymaster, permit2: plan.policy.permit2 },
    },
    ...(operation ? { operation: (({ deploysAccount: _d, ...op }) => op)(operation) } : {}),
  }
  return JSON.parse(
    JSON.stringify(wire, (_key, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    ),
  )
}
