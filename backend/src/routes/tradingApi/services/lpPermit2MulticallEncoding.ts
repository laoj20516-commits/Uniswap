/**
 * Prepend PositionManager Permit2Forwarder permit / permitBatch into multicall.
 * Production: packages/v4-periphery PositionManager.multicall.t.sol
 */

import { BigNumber } from '@ethersproject/bignumber'
import { Contract } from '@ethersproject/contracts'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'

const PERMIT_DETAILS_STRUCT = '(address token,uint160 amount,uint48 expiration,uint48 nonce)'

const POSITION_MANAGER_PERMIT_ABI = [
  `function permit(address owner, (${PERMIT_DETAILS_STRUCT} details,address spender,uint256 sigDeadline) permitSingle, bytes signature) external payable returns (bytes)`,
  `function permitBatch(address owner, (${PERMIT_DETAILS_STRUCT}[] details,address spender,uint256 sigDeadline) _permitBatch, bytes signature) external payable returns (bytes)`,
  'function multicall(bytes[] data) external payable returns (bytes[])',
] as const

export type LpPermitDetailsLike = {
  token: string
  amount: unknown
  expiration: unknown
  nonce: unknown
}

export type LpPermitSingleLike = {
  details: LpPermitDetailsLike
  spender: string
  sigDeadline: string
}

export type LpPermitBatchLike = {
  details: LpPermitDetailsLike[]
  spender: string
  sigDeadline: string
}

/**
 * Permit numeric fields may arrive as strings, numbers, ethers BigNumber, or the
 * JSON shape `{ type: 'BigNumber', hex }` after Express serializes AllowanceTransfer values.
 * Plain `String(obj)` becomes `[object Object]` and ABI-encoding throws INVALID_ARGUMENT.
 */
export function coercePermitNumericToString(value: unknown): string {
  if (value == null) {
    return '0'
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : '0'
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.trunc(value))
  }
  if (typeof value === 'bigint') {
    return value.toString()
  }
  if (BigNumber.isBigNumber(value)) {
    return value.toString()
  }
  if (typeof value === 'object') {
    const record = value as { hex?: unknown; _hex?: unknown }
    const hex =
      typeof record.hex === 'string' && record.hex.length > 0
        ? record.hex
        : typeof record._hex === 'string' && record._hex.length > 0
          ? record._hex
          : null
    if (hex) {
      return BigNumber.from(hex).toString()
    }
  }
  throw new Error(
    `coercePermitNumericToString: unsupported value (${typeof value}=${String(value)})`,
  )
}

function normalizeDetails(d: LpPermitDetailsLike): {
  token: string
  amount: string
  expiration: string
  nonce: string
} {
  return {
    token: String(d.token),
    amount: coercePermitNumericToString(d.amount),
    expiration: coercePermitNumericToString(d.expiration),
    nonce: coercePermitNumericToString(d.nonce),
  }
}

/** Detect PermitBatch vs PermitSingle from Trading API batchPermitData.values. */
export function parseLpPermitValues(
  values: unknown,
): { kind: 'single'; permit: LpPermitSingleLike } | { kind: 'batch'; permit: LpPermitBatchLike } | null {
  if (values == null || typeof values !== 'object') {
    return null
  }
  const v = values as Record<string, unknown>
  const spender = typeof v.spender === 'string' ? v.spender : null
  if (!spender || v.sigDeadline == null) {
    return null
  }
  const details = v.details
  if (Array.isArray(details) && details.length > 0) {
    const normalized = details
      .filter((d): d is Record<string, unknown> => d != null && typeof d === 'object')
      .map((d) =>
        normalizeDetails({
          token: String(d.token ?? ''),
          amount: d.amount ?? '0',
          expiration: d.expiration ?? '0',
          nonce: d.nonce ?? '0',
        }),
      )
      .filter((d) => d.token.length > 0)
    if (normalized.length === 0) {
      return null
    }
    return {
      kind: 'batch',
      permit: {
        details: normalized,
        spender,
        sigDeadline: coercePermitNumericToString(v.sigDeadline),
      },
    }
  }
  if (details != null && typeof details === 'object' && !Array.isArray(details)) {
    const d = details as Record<string, unknown>
    const token = String(d.token ?? '')
    if (!token) {
      return null
    }
    return {
      kind: 'single',
      permit: {
        details: normalizeDetails({
          token,
          amount: d.amount ?? '0',
          expiration: d.expiration ?? '0',
          nonce: d.nonce ?? '0',
        }),
        spender,
        sigDeadline: coercePermitNumericToString(v.sigDeadline),
      },
    }
  }
  return null
}

/**
 * Encode permit or permitBatch calldata, then multicall([permitCall, ...followOnCalls]).
 * If signature/values missing, returns followOnCalls as a single call (or first element if one).
 */
export function prependLpPermit2ToPositionManagerCalldata(params: {
  owner: string
  signature?: string | null
  batchPermitDataValues?: unknown
  /** Existing PM calldata pieces (modifyLiquidities and optional initializePool). */
  followOnCalls: string[]
}): string {
  const followOn = params.followOnCalls.filter((c) => typeof c === 'string' && c.length > 0)
  if (followOn.length === 0) {
    throw new Error('prependLpPermit2ToPositionManagerCalldata: no follow-on calls')
  }

  const sig = typeof params.signature === 'string' ? params.signature.trim() : ''
  const parsed = sig ? parseLpPermitValues(params.batchPermitDataValues) : null
  const iface = new Contract(NATIVE_ADDRESS_FOR_TRADING_API, [...POSITION_MANAGER_PERMIT_ABI]).interface

  if (!parsed) {
    if (followOn.length === 1) {
      return followOn[0]!
    }
    return iface.encodeFunctionData('multicall', [followOn])
  }

  const permitCall =
    parsed.kind === 'batch'
      ? iface.encodeFunctionData('permitBatch', [params.owner, parsed.permit, sig])
      : iface.encodeFunctionData('permit', [params.owner, parsed.permit, sig])

  return iface.encodeFunctionData('multicall', [[permitCall, ...followOn]])
}
