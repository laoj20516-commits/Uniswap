import { encodeFunctionData, isAddressEqual, parseAbi, type Address, type Hex } from 'viem'

const revokeAbi = parseAbi(['function revoke()'])
const lockdownAbi = parseAbi(['function lockdown((address token, address spender)[] approvals)'])

/**
 * Funding transfer of the owner for a self-paid cleanup, signed with exactly these parameters. The
 * owner is EIP-7702 delegated, so receiving ETH runs the delegate's code: the gas limit is sized from a
 * simulation of that receipt (24,400 gas on Sepolia, 2026-10-21) with margin, not from a plain
 * 21,000-gas transfer. The amount is the cleanup budget: no top-up follows it.
 */
export const EOA7702_CLEANUP_FUNDING = {
  amountWei: 1_000_000_000_000_000n,
  gas: 40_000n,
  maxFeePerGas: 3_000_000_000n,
  maxPriorityFeePerGas: 1_000_000_000n,
} as const

/** Highest fee the signed funding transaction can pay: gas limit × max fee. */
export const EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI = EOA7702_CLEANUP_FUNDING.gas * EOA7702_CLEANUP_FUNDING.maxFeePerGas
/** Highest total the funder can lose to the funding transaction: amount + fee cap. */
export const EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI = EOA7702_CLEANUP_FUNDING.amountWei + EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI
/** A fresh estimate must leave at least 25% headroom under the fixed gas limit. */
export const EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE = (EOA7702_CLEANUP_FUNDING.gas * 4n) / 5n

export interface Eoa7702CleanupCall {
  label: 'REVOKE_POLICY' | 'PERMIT2_LOCKDOWN'
  to: Address
  value: 0n
  data: Hex
}

/**
 * The owner's two cleanup calls for a retired spender: permanent `revoke()` of its Policy, then
 * Permit2 `lockdown` of exactly (token, that spender). The shared ERC-20 allowance to Permit2 and any
 * other spender's Permit2 allowance are never touched.
 */
export function eoa7702CleanupCalls(args: { spender: Address; token: Address; permit2: Address }): Eoa7702CleanupCall[] {
  return [
    { label: 'REVOKE_POLICY', to: args.spender, value: 0n, data: encodeFunctionData({ abi: revokeAbi, functionName: 'revoke' }) },
    {
      label: 'PERMIT2_LOCKDOWN',
      to: args.permit2,
      value: 0n,
      data: encodeFunctionData({ abi: lockdownAbi, functionName: 'lockdown', args: [[{ token: args.token, spender: args.spender }]] }),
    },
  ]
}

export interface Eoa7702CleanupFundingTransaction {
  chainId: number
  from: Address
  to: Address
  value: bigint
  data: '0x'
  gas: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
  nonce: number
}

/** The exact funding transfer; only the nonce comes from the caller, nothing from the node. */
export function buildEoa7702CleanupFundingTransaction(args: { chainId: number; funder: Address; owner: Address; nonce: number }): Eoa7702CleanupFundingTransaction {
  return {
    chainId: args.chainId,
    from: args.funder,
    to: args.owner,
    value: EOA7702_CLEANUP_FUNDING.amountWei,
    data: '0x',
    gas: EOA7702_CLEANUP_FUNDING.gas,
    maxFeePerGas: EOA7702_CLEANUP_FUNDING.maxFeePerGas,
    maxPriorityFeePerGas: EOA7702_CLEANUP_FUNDING.maxPriorityFeePerGas,
    nonce: args.nonce,
  }
}

export interface Eoa7702CleanupSpenderView {
  policyOwner: Address
  activated: boolean
  paused: boolean
  revoked: boolean
  permit2Amount: bigint
}

/** Chain state read at one block before the funding transfer. */
export interface Eoa7702CleanupWorld {
  chainId: number
  baseFeePerGas: bigint
  owner: { address: Address; balance: bigint; entryPointDeposit: bigint; delegatedToConfiguredImplementation: boolean }
  funder: { address: Address; balance: bigint; nonceLatest: number; noncePending: number }
  target: Eoa7702CleanupSpenderView
  successor: Eoa7702CleanupSpenderView
  simulations: Record<Eoa7702CleanupCall['label'], boolean>
  /** The funding transfer itself simulated from the funder against the delegated owner. */
  funding: { simulated: boolean; gasEstimate: bigint | null }
}

export function checkEoa7702CleanupFunding(world: Eoa7702CleanupWorld, expected: { chainId: number; owner: Address; funder: Address }): string[] {
  const errors: string[] = []
  if (world.chainId !== expected.chainId) errors.push('CLEANUP_CHAIN_MISMATCH')
  if (!isAddressEqual(world.owner.address, expected.owner)) errors.push('CLEANUP_OWNER_MISMATCH')
  if (!isAddressEqual(world.funder.address, expected.funder)) errors.push('CLEANUP_FUNDER_MISMATCH')
  if (world.owner.balance !== 0n) errors.push('CLEANUP_OWNER_BALANCE_NONZERO')
  if (world.owner.entryPointDeposit !== 0n) errors.push('CLEANUP_OWNER_DEPOSIT_NONZERO')
  if (!world.owner.delegatedToConfiguredImplementation) errors.push('CLEANUP_OWNER_NOT_DELEGATED')
  if (!isAddressEqual(world.target.policyOwner, expected.owner)) errors.push('CLEANUP_TARGET_OWNER_MISMATCH')
  if (world.target.revoked) errors.push('CLEANUP_TARGET_ALREADY_REVOKED')
  if (!isAddressEqual(world.successor.policyOwner, expected.owner)) errors.push('CLEANUP_SUCCESSOR_OWNER_MISMATCH')
  if (!world.successor.activated || world.successor.paused || world.successor.revoked) errors.push('CLEANUP_SUCCESSOR_NOT_ACTIVE')
  for (const [label, ok] of Object.entries(world.simulations)) if (!ok) errors.push(`CLEANUP_SIMULATION_FAILED:${label}`)
  if (!world.funding.simulated || world.funding.gasEstimate === null) errors.push('CLEANUP_FUNDING_SIMULATION_FAILED')
  else if (world.funding.gasEstimate > EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE) errors.push('CLEANUP_FUNDING_GAS_ESTIMATE_ABOVE_LIMIT')
  if (world.funder.nonceLatest !== world.funder.noncePending) errors.push('CLEANUP_FUNDER_PENDING_TX')
  if (world.funder.balance < EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI) errors.push('CLEANUP_FUNDER_BALANCE_LOW')
  if (world.baseFeePerGas + EOA7702_CLEANUP_FUNDING.maxPriorityFeePerGas > EOA7702_CLEANUP_FUNDING.maxFeePerGas) errors.push('CLEANUP_BASE_FEE_ABOVE_CAP')
  return errors
}

/**
 * Right before the wallet sends the cleanup: the owner holds exactly the funded amount and no
 * EntryPoint deposit, and the target is still unrevoked. This bounds the self-pay funds available at
 * that moment; it does not constrain the fee the wallet signs, nor funds that arrive afterwards — the
 * wallet's payment method and fee are still checked on screen.
 */
export function checkEoa7702CleanupPreSend(world: Pick<Eoa7702CleanupWorld, 'owner' | 'target' | 'successor'>): string[] {
  const errors: string[] = []
  if (world.owner.balance !== EOA7702_CLEANUP_FUNDING.amountWei) errors.push('CLEANUP_OWNER_BALANCE_UNEXPECTED')
  if (world.owner.entryPointDeposit !== 0n) errors.push('CLEANUP_OWNER_DEPOSIT_NONZERO')
  if (world.target.revoked) errors.push('CLEANUP_TARGET_ALREADY_REVOKED')
  if (!world.successor.activated || world.successor.paused || world.successor.revoked) errors.push('CLEANUP_SUCCESSOR_NOT_ACTIVE')
  return errors
}
