import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountCodeHash,
  controlledAccountEmergencyExit,
  controlledAccountFactoryData,
  predictControlledAccount,
} from 'features/SyncNodePermit2/controlled4337Account'
import type {
  SyncNodeAccountBatch,
  SyncNodeAccountCall,
  SyncNodeExecutionAccount,
  SyncNodePermit2Payload,
  SyncNodePermit2Plan,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { encodeFunctionData, erc20Abi, getAddress, parseAbi, type Address, type Hex } from 'viem'

export const PERMIT2_FIXTURE_OWNER = getAddress('0x70997970c51812dc3a010c7d01b50e0d17dc79c8')
export const PERMIT2_FIXTURE_TOKEN = getAddress('0x801a52e09193e533770075fe4e1f15065ea39016')
export const PERMIT2_FIXTURE_PERMIT2 = getAddress('0x000000000022d473030f116ddee9f6b43ac78ba3')
export const PERMIT2_FIXTURE_SPENDER = getAddress('0x5fbdb2315678afecb367f032d93f642f64180aa3')
const PERMIT2_FIXTURE_TREASURY = getAddress('0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc')
export const PERMIT2_FIXTURE_NOW = 1_800_000_000
export const PERMIT2_FIXTURE_PLAN_ID = '0b8f3c1e-5d7a-4c2b-9e61-2f4a8d3b7c10'
const PERMIT2_FIXTURE_AMOUNT = 5_000_000n
export const PERMIT2_FIXTURE_SIGNATURE: Hex = `0x${'1b'.repeat(65)}`

export const PERMIT2_FIXTURE_BATCH_EXPIRATION = PERMIT2_FIXTURE_NOW + 30 * 86_400

const permit2ApproveAbi = parseAbi(['function approve(address token,address spender,uint160 amount,uint48 expiration)'])
const activateAbi = parseAbi(['function activatePermit2Allowance(address token)'])

export const PERMIT2_FIXTURE_POLICY_ID = 'sp_test_policy'
export const PERMIT2_FIXTURE_PLAN_HASH: Hex = `0x${'5a'.repeat(32)}`
export const PERMIT2_FIXTURE_PLAN_TOKEN: Hex = `0x${'7a'.repeat(32)}`
/** Level 2 generation of the SyncNode forge deployment (same addresses as the SyncNode vectors). */
export const PERMIT2_FIXTURE_ACCOUNT_FACTORY = getAddress('0xF62849F9A0B5Bf2913b396098F7c7019b51A820a')
export const PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION = getAddress('0x4f81992FCe2E1846dD528eC0102e6eE1f61ed3e2')
export const PERMIT2_FIXTURE_PAYMASTER = getAddress('0x2e234DAe75C793f67A35089C9d99245E1C58470b')
/** The fixture owner's Controlled4337Account. */
export const PERMIT2_FIXTURE_EXECUTION_ACCOUNT = predictControlledAccount({
  factory: PERMIT2_FIXTURE_ACCOUNT_FACTORY,
  implementation: PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION,
  controller: PERMIT2_FIXTURE_OWNER,
})

/** `GET /execution-account` body for the fixture owner's deployed account, as SyncNode sends it. */
export function createExecutionAccountBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    controller: PERMIT2_FIXTURE_OWNER,
    executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    accountFactory: PERMIT2_FIXTURE_ACCOUNT_FACTORY,
    accountImplementation: PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION,
    deployed: true,
    token: PERMIT2_FIXTURE_TOKEN,
    spender: PERMIT2_FIXTURE_SPENDER,
    permit2: PERMIT2_FIXTURE_PERMIT2,
    balance: '19000000',
    permit2TokenAllowance: '1000000',
    authorization: {
      source: 'PERMIT2',
      tokenDisabled: false,
      permit2Amount: '1000000',
      permit2Expiration: String(PERMIT2_FIXTURE_BATCH_EXPIRATION),
      remainingLifetime: '1000000',
      pullableNow: '1000000',
      limitedBy: 'permit2Allowance',
      chainTimestamp: String(PERMIT2_FIXTURE_NOW),
    },
    emergencyExit: {
      to: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
      data: controlledAccountEmergencyExit({ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER }),
      value: '0',
    },
    ...overrides,
  }
}

/** Parsed deployed execution account with a live allowance and tokens; overrides change the exposure. */
export function createExecutionAccount(
  overrides: Partial<Extract<SyncNodeExecutionAccount, { deployed: true }>> = {},
): Extract<SyncNodeExecutionAccount, { deployed: true }> {
  return {
    deployed: true,
    controller: PERMIT2_FIXTURE_OWNER,
    executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    token: PERMIT2_FIXTURE_TOKEN,
    spender: PERMIT2_FIXTURE_SPENDER,
    balance: 19_000_000n,
    permit2TokenAllowance: 1_000_000n,
    permit2Amount: 1_000_000n,
    permit2Expiration: BigInt(PERMIT2_FIXTURE_BATCH_EXPIRATION),
    remainingLifetime: 1_000_000n,
    pullableNow: 1_000_000n,
    tokenDisabled: false,
    chainTimestamp: BigInt(PERMIT2_FIXTURE_NOW),
    emergencyExit: {
      to: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
      data: controlledAccountEmergencyExit({ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER }),
    },
    ...overrides,
  }
}

/** `token.approve(spender, amount)`; `approve(Permit2, 0)` is the reset call of the exact-allowance policy. */
export function erc20ApproveCall(
  amount: bigint,
  overrides: { spender?: Address; to?: Address } = {},
): SyncNodeAccountCall {
  return {
    to: overrides.to ?? PERMIT2_FIXTURE_TOKEN,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [overrides.spender ?? PERMIT2_FIXTURE_PERMIT2, amount] }),
    kind: amount === 0n ? 'ERC20_APPROVE_ZERO' : 'ERC20_APPROVE_PERMIT2',
  }
}

/** `Permit2.approve(token, spender, amount, expiration)`. */
export function permit2ApproveCall(
  overrides: { amount?: bigint; spender?: Address; expiration?: number } = {},
): SyncNodeAccountCall {
  return {
    to: PERMIT2_FIXTURE_PERMIT2,
    data: encodeFunctionData({
      abi: permit2ApproveAbi,
      functionName: 'approve',
      args: [
        PERMIT2_FIXTURE_TOKEN,
        overrides.spender ?? PERMIT2_FIXTURE_SPENDER,
        overrides.amount ?? PERMIT2_FIXTURE_AMOUNT,
        overrides.expiration ?? PERMIT2_FIXTURE_BATCH_EXPIRATION,
      ],
    }),
    kind: 'PERMIT2_APPROVE',
  }
}

/** `spender.activatePermit2Allowance(token)`. */
export function activateCall(to: Address = PERMIT2_FIXTURE_SPENDER): SyncNodeAccountCall {
  return {
    to,
    data: encodeFunctionData({ abi: activateAbi, functionName: 'activatePermit2Allowance', args: [PERMIT2_FIXTURE_TOKEN] }),
    kind: 'ACTIVATE',
  }
}

/** A PERMIT2 plan: the allowance to Permit2 already covers the amount, one PermitSingle to sign. */
export function createPermit2Plan(overrides: Partial<SyncNodePermit2Plan> = {}): SyncNodePermit2Plan {
  return {
    id: PERMIT2_FIXTURE_PLAN_ID,
    owner: PERMIT2_FIXTURE_OWNER,
    chainId: UniverseChainId.Sepolia,
    token: PERMIT2_FIXTURE_TOKEN,
    permit2: PERMIT2_FIXTURE_PERMIT2,
    spender: PERMIT2_FIXTURE_SPENDER,
    amount: PERMIT2_FIXTURE_AMOUNT,
    method: 'PERMIT2',
    treasury: PERMIT2_FIXTURE_TREASURY,
    maxPerPull: 1_000_000n,
    maxPerDay: 2_000_000n,
    permitTtlSeconds: 30 * 86_400,
    planExpiresAt: PERMIT2_FIXTURE_NOW + 1_800,
    allowance: PERMIT2_FIXTURE_AMOUNT,
    accountBatch: null,
    lifetime: { frozenBudget: null, grantable: PERMIT2_FIXTURE_AMOUNT },
    alreadyAuthorized: false,
    ...overrides,
  }
}

/** The plan as the backend sends it (amounts as decimal strings). */
export function createPermit2PlanBody(
  overrides: Record<string, unknown> = {},
  plan: SyncNodePermit2Plan = createPermit2Plan(),
): Record<string, unknown> {
  return {
    ...plan,
    amount: plan.amount.toString(),
    maxPerPull: plan.maxPerPull.toString(),
    maxPerDay: plan.maxPerDay.toString(),
    allowance: plan.allowance.toString(),
    accountBatch: plan.accountBatch && {
      ...plan.accountBatch,
      calls: plan.accountBatch.calls.map((call) => ({ ...call, value: '0x0' })),
      accountTokenBalance: plan.accountBatch.accountTokenBalance.toString(),
    },
    lifetime: { frozenBudget: null, grantable: plan.lifetime.grantable.toString() },
    ...overrides,
  }
}

/** An ERC2612 plan: the allowance to Permit2 is short, the spender's EIP-2612 authorization TTL as validity. */
export function createErc2612Plan(overrides: Partial<SyncNodePermit2Plan> = {}): SyncNodePermit2Plan {
  return createPermit2Plan({ method: 'ERC2612', allowance: 0n, permitTtlSeconds: 30 * 86_400, ...overrides })
}

/** Sponsored Approval Plan V2 (Level 2) terms for the fixture owner's Controlled4337Account, not yet deployed. */
export function createAccountBatch(overrides: Partial<SyncNodeAccountBatch> = {}): SyncNodeAccountBatch {
  return {
    version: 2,
    planHash: PERMIT2_FIXTURE_PLAN_HASH,
    policyId: PERMIT2_FIXTURE_POLICY_ID,
    controller: PERMIT2_FIXTURE_OWNER,
    executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    accountFamily: 'ERC4337',
    accountImplementation: PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION,
    accountFactory: PERMIT2_FIXTURE_ACCOUNT_FACTORY,
    accountFactoryData: controlledAccountFactoryData(PERMIT2_FIXTURE_OWNER),
    accountCodeHash: controlledAccountCodeHash(PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION),
    entryPoint: SYNCNODE_ENTRY_POINT_V07,
    expectedPaymaster: PERMIT2_FIXTURE_PAYMASTER,
    expiration: PERMIT2_FIXTURE_BATCH_EXPIRATION,
    createdAt: PERMIT2_FIXTURE_NOW,
    expiresAt: PERMIT2_FIXTURE_NOW + 1_800,
    calls: [erc20ApproveCall(PERMIT2_FIXTURE_AMOUNT), permit2ApproveCall(), activateCall()],
    accountDeployed: false,
    accountTokenBalance: PERMIT2_FIXTURE_AMOUNT,
    planToken: PERMIT2_FIXTURE_PLAN_TOKEN,
    ...overrides,
  }
}

/**
 * An ACCOUNT_BATCH plan with no allowance to Permit2: approve(Permit2, amount), Permit2.approve,
 * activate. Pass `allowance` and matching `calls` for the reset variant.
 */
export function createAccountBatchPlan(
  overrides: Partial<SyncNodePermit2Plan> & { calls?: SyncNodeAccountCall[] } = {},
): SyncNodePermit2Plan {
  const { calls, ...planOverrides } = overrides
  return createPermit2Plan({
    method: 'ACCOUNT_BATCH',
    allowance: 0n,
    accountBatch: createAccountBatch(calls ? { calls } : {}),
    ...planOverrides,
  })
}

type Erc2612Payload = Extract<SyncNodePermit2Payload, { method: 'ERC2612' }>

export function createErc2612Payload(
  plan: SyncNodePermit2Plan,
  overrides: Partial<Erc2612Payload['erc2612']> & { planId?: string } = {},
): Erc2612Payload {
  const { planId, ...erc2612 } = overrides
  return {
    method: 'ERC2612',
    planId: planId ?? plan.id,
    chainId: plan.chainId,
    erc2612: {
      domain: { name: 'USDC', version: '2', chainId: plan.chainId, verifyingContract: plan.token },
      owner: plan.owner,
      spender: plan.spender,
      value: plan.amount,
      nonce: 0n,
      deadline: BigInt(PERMIT2_FIXTURE_NOW + 600),
      ...erc2612,
    },
  }
}

export function createPermit2Payload(
  plan: SyncNodePermit2Plan,
  overrides: {
    planId?: string
    spender?: Address
    token?: Address
    amount?: bigint
    expiration?: number
    sigDeadline?: bigint
  } = {},
): Extract<SyncNodePermit2Payload, { method: 'PERMIT2' }> {
  return {
    method: 'PERMIT2',
    planId: overrides.planId ?? plan.id,
    chainId: plan.chainId,
    permit2: plan.permit2,
    permit: {
      details: {
        token: overrides.token ?? plan.token,
        amount: overrides.amount ?? plan.amount,
        expiration: overrides.expiration ?? PERMIT2_FIXTURE_NOW + plan.permitTtlSeconds,
        nonce: 7,
      },
      spender: overrides.spender ?? plan.spender,
      sigDeadline: overrides.sigDeadline ?? BigInt(PERMIT2_FIXTURE_NOW + 600),
    },
  }
}
