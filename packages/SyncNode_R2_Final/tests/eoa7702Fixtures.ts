import { getAddress, keccak256, toHex, type Hex } from 'viem'
import {
  AMBIRE_ACCOUNT_7702_SEPOLIA,
  AMBIRE_ACCOUNT_7702_SEPOLIA_CODE_HASH,
} from '../src/level3/eoa7702/ambireAccount7702.js'
import type { Eoa7702CleanupWorld } from '../src/level3/eoa7702/eoa7702Cleanup.js'
import { createEoa7702Plan, type Eoa7702Plan, type Eoa7702Terms } from '../src/level3/eoa7702/eoa7702Plan.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'
import type { SignableUserOperation } from '../src/sponsored/userOperation.js'

export const OWNER = getAddress('0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640')
export const TOKEN = getAddress('0x801a52e09193e533770075fe4e1F15065EA39016')
export const PERMIT2 = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
export const SPENDER = getAddress('0x1111111111111111111111111111111111111111')
export const PAYMASTER = getAddress('0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC')
export const PAYMASTER_SIGNER = getAddress('0x9464af7Ce2eAc8f699dbd05B8667d9eFCF7B99A7')
export const SEPOLIA = 11155111
export const CREATED_AT = 1_800_000_000n

export const pin = (label: string): Hex => keccak256(toHex(label))

export function eoa7702Terms(overrides: Partial<Eoa7702Terms> = {}): Eoa7702Terms {
  return {
    planId: 'plan-eoa-1',
    policyId: 'level3-eoa7702-sepolia',
    chainId: SEPOLIA,
    owner: OWNER,
    binding: {
      chainId: SEPOLIA,
      entryPoint: ENTRY_POINT_V07,
      paymaster: PAYMASTER,
      paymasterSigner: PAYMASTER_SIGNER,
      permit2: PERMIT2,
      delegateImplementation: AMBIRE_ACCOUNT_7702_SEPOLIA,
      delegateCodeHash: AMBIRE_ACCOUNT_7702_SEPOLIA_CODE_HASH,
    },
    entryPointCodeHash: pin('entryPoint'),
    paymasterCodeHash: pin('paymaster'),
    permit2CodeHash: pin('permit2'),
    spenderCodeHash: pin('spender'),
    tokenCodeHash: pin('token'),
    currentErc20Allowance: 0n,
    minActiveWindow: 3_600n,
    spender: SPENDER,
    policy: {
      owner: OWNER,
      token: TOKEN,
      permit2: PERMIT2,
      treasury: getAddress('0x428Fe41249298851dA9af51F9A54DD863Fd4731b'),
      operator: getAddress('0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6'),
      guardian: getAddress('0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7'),
      maxPerOperation: 1_000_000n,
      maxPerDay: 2_000_000n,
      lifetimeBudget: 5_000_000n,
      expiration: 1_802_592_000,
      mode: 'STANDING',
      permittedOperations: `0x${'00'.repeat(32)}`,
      version: 1,
    },
    approvedAmount: 5_000_000n,
    permit2Expiration: 1_802_592_000n,
    permit2Nonce: 0n,
    createdAt: CREATED_AT,
    expiresAt: CREATED_AT + 900n,
    ...overrides,
  }
}

export function eoa7702Plan(overrides: Partial<Eoa7702Terms> = {}): Eoa7702Plan {
  return createEoa7702Plan(eoa7702Terms(overrides))
}

export const CLEANUP_FUNDER = getAddress('0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7')

/** Pre-funding cleanup state as previewed on Sepolia (2026-10-21): delegated owner with nothing to spend. */
export function cleanupWorld(change: (w: Eoa7702CleanupWorld) => void = () => {}): Eoa7702CleanupWorld {
  const w: Eoa7702CleanupWorld = {
    chainId: SEPOLIA,
    baseFeePerGas: 14n,
    owner: { address: OWNER, balance: 0n, entryPointDeposit: 0n, delegatedToConfiguredImplementation: true },
    funder: { address: CLEANUP_FUNDER, balance: 10n ** 18n, nonceLatest: 178, noncePending: 178 },
    target: { policyOwner: OWNER, activated: true, paused: false, revoked: false, permit2Amount: 5_000_000n },
    successor: { policyOwner: OWNER, activated: true, paused: false, revoked: false, permit2Amount: 5_000_000n },
    simulations: { REVOKE_POLICY: true, PERMIT2_LOCKDOWN: true },
    funding: { simulated: true, gasEstimate: 24_400n },
  }
  change(w)
  return w
}

/** The operation Ambire would send for `plan` with its observed gas estimates (2026-10-19). */
export function eoa7702Operation(plan: Eoa7702Plan, overrides: Partial<SignableUserOperation> = {}): SignableUserOperation {
  return {
    sender: plan.owner,
    nonce: 0n,
    callData: plan.callData,
    callGasLimit: 0x043537n,
    verificationGasLimit: 0x0333een,
    preVerificationGas: 0xe19an,
    maxFeePerGas: 1_200_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymasterVerificationGasLimit: 60_000n,
    paymasterPostOpGasLimit: 0n,
    ...overrides,
  }
}
