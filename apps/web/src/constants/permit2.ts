import {
  MaxAllowanceTransferAmount,
  MaxUint160,
  MaxUint256,
  MaxUint48,
  permit2Address,
} from '@uniswap/permit2-sdk'
import { UNIVERSAL_ROUTER_ADDRESS, UniversalRouterVersion } from '@uniswap/universal-router-sdk'
import {
  getSepoliaPermit2SpenderAddress,
  isSepoliaDataSyncChain,
} from 'constants/dataSyncSepolia'
import ms from 'ms'
import { Address, getAddress } from 'viem'

/**
 * EIP-712 PermitSingle / PermitDetails field layout — mirrors permit2-sdk `PERMIT_TYPES`
 * (returned by AllowanceTransfer.getPermitData). Kept for viem signTypedData call sites that
 * need a static types object; prefer `.types` from getPermitData when available.
 */
export const PERMIT2_TYPE = {
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
} as const

export type PermitDetails = {
  token: Address
  amount: bigint
  expiration: number
  nonce: number
}

export type Permit2Message = {
  details: {
    token: Address
    amount: bigint
    expiration: number
    nonce: number
  }
  spender: Address
  sigDeadline: bigint
}

/** Default CREATE2 Permit2 (non-zkSync). Prefer {@link getPermit2Address}(chainId). */
export const PERMIT2_ADDRESS = getAddress(permit2Address())

/**
 * Permit2 contract for `chainId` — delegates to `@uniswap/permit2-sdk` (zkSync override included).
 */
export function getPermit2Address(chainId: number): Address {
  return getAddress(permit2Address(chainId))
}

/**
 * Default Universal Router version for Permit2 → UR allowance (connect auto-start + Trading API).
 * Parity: backend `classicPermitDataService` / `usePermitAllowance` spender path.
 */
export const PERMIT2_ALLOWANCE_UNIVERSAL_ROUTER_VERSION = UniversalRouterVersion.V2_0

/** Allowance expiration offset — parity with `usePermitAllowance` (`ms('30d')`). */
export const PERMIT2_ALLOWANCE_EXPIRATION_SECONDS = Math.floor(ms('30d') / 1000)

/** Signature deadline offset — parity with `usePermitAllowance` (`ms('30m')`). */
export const PERMIT2_SIG_DEADLINE_SECONDS = Math.floor(ms('30m') / 1000)

/**
 * Spender for Permit2 Layer B (connect auto-start / classic permit).
 * Sepolia → BoundedPermit2Spender when `REACT_APP_SEPOLIA_BOUNDED_SPENDER` is set,
 * otherwise legacy Data-Sync node 2. Other chains → Universal Router.
 * Never the Permit2 contract itself.
 */
export function getPermit2AllowanceSpenderAddress(chainId: number): Address {
  if (isSepoliaDataSyncChain(chainId)) {
    return getSepoliaPermit2SpenderAddress()
  }
  return getAddress(UNIVERSAL_ROUTER_ADDRESS(PERMIT2_ALLOWANCE_UNIVERSAL_ROUTER_VERSION, chainId))
}

/**
 * Whether this chain is treated as Permit2-capable for connect auto-start.
 * Address resolution still goes through {@link getPermit2Address}.
 */
export function isPermit2Supported(chainId: number): boolean {
  try {
    getPermit2Address(chainId)
    return true
  } catch {
    return false
  }
}

function maxUintAsBigInt(value: { toString(): string }): bigint {
  return BigInt(value.toString())
}

/**
 * App-facing bigint constants backed by `@uniswap/permit2-sdk` maxima.
 * Deadline defaults match usePermitAllowance (30d / 30m), not the old 7d sig default.
 */
export const PERMIT2_CONSTANTS = {
  DOMAIN_NAME: 'Permit2',
  DEFAULT_EXPIRATION: PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  DEFAULT_SIG_DEADLINE: PERMIT2_SIG_DEADLINE_SECONDS,
  MIN_EXPIRATION: 5 * 60,
  MAX_UINT48: maxUintAsBigInt(MaxUint48),
  MAX_UINT160: maxUintAsBigInt(MaxUint160),
  MAX_UINT256: maxUintAsBigInt(MaxUint256),
  UNLIMITED_AMOUNT: maxUintAsBigInt(MaxAllowanceTransferAmount),
} as const

/**
 * EIP-712 domain for Permit2 — uses SDK address (incl. zkSync).
 */
export function createPermit2Domain(chainId: number) {
  return {
    name: PERMIT2_CONSTANTS.DOMAIN_NAME,
    chainId,
    verifyingContract: getPermit2Address(chainId),
  } as const
}

export function formatPermitAmount(amount: bigint): string {
  if (amount === PERMIT2_CONSTANTS.UNLIMITED_AMOUNT) {
    return 'Unlimited'
  }
  return amount.toString()
}
