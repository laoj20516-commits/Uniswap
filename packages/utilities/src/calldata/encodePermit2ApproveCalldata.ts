import { Interface } from '@ethersproject/abi'
import methodHashToFunctionSignature from 'utilities/src/calldata/methodHashToFunctionSignature'

/**
 * Selectors aligned with `methodHashToFunctionSignature.ts` (ABI-generated hash map).
 * Used by gas-fee classification and Permit2 approve encoding closed loop.
 */
export const ERC20_APPROVE_METHOD_HASH = '095ea7b3' as const
export const EIP2612_PERMIT_METHOD_HASH = 'd505accf' as const
/** Permit2 `approve(address,address,uint160,uint48)` — same as map key `87517c45`. */
export const PERMIT2_APPROVE_METHOD_HASH = '87517c45' as const

const PERMIT2_APPROVE_INTERFACE = new Interface([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
])

/** Normalize tx `data` to 8-char lowercase method hash (no `0x`), or undefined. */
export function getCalldataMethodHash(data: string | undefined | null): string | undefined {
  if (data == null) {
    return undefined
  }
  const trimmed = data.trim()
  if (!trimmed || trimmed === '0x') {
    return undefined
  }
  const hex = trimmed.startsWith('0x') || trimmed.startsWith('0X') ? trimmed.slice(2) : trimmed
  if (hex.length < 8) {
    return undefined
  }
  return hex.slice(0, 8).toLowerCase()
}

/**
 * True when calldata is ERC-20 approve, EIP-2612 permit, or Permit2 approve
 * (gas-fee probes / EIP-5792 batches should use approval-style gas defaults).
 */
export function isApprovalStyleCalldata(data: string | undefined | null): boolean {
  const hash = getCalldataMethodHash(data)
  if (!hash) {
    return false
  }
  return (
    hash === ERC20_APPROVE_METHOD_HASH ||
    hash === EIP2612_PERMIT_METHOD_HASH ||
    hash === PERMIT2_APPROVE_METHOD_HASH
  )
}

/**
 * Permit2 `approve(address,address,uint160,uint48)` — selector {@link PERMIT2_APPROVE_METHOD_HASH}.
 */
export function encodePermit2ApproveCalldata(
  token: string,
  spender: string,
  amount: bigint,
  expiration: number | bigint,
): string {
  const data = PERMIT2_APPROVE_INTERFACE.encodeFunctionData('approve', [
    token,
    spender,
    amount,
    expiration,
  ])
  if (!data.startsWith(`0x${PERMIT2_APPROVE_METHOD_HASH}`)) {
    throw new Error(
      `encodePermit2ApproveCalldata: unexpected selector (expected 0x${PERMIT2_APPROVE_METHOD_HASH})`,
    )
  }
  // Closed loop: map entry must stay in sync with encode (see generateFunctionSignatureHashesFromABIs).
  if (methodHashToFunctionSignature(PERMIT2_APPROVE_METHOD_HASH) == null) {
    throw new Error(
      `encodePermit2ApproveCalldata: missing methodHashToFunctionSignature entry for ${PERMIT2_APPROVE_METHOD_HASH}`,
    )
  }
  return data
}
