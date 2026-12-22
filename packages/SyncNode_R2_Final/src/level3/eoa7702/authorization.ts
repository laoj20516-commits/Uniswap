import { getAddress, isAddress, isAddressEqual, type Address, type Hex } from 'viem'
import { recoverAuthorizationAddress } from 'viem/utils'

/** A signed EIP-7702 authorization tuple as a wallet forwards it in `userOp.eip7702Auth`. */
export interface Eoa7702Authorization {
  address: Address
  chainId: number
  nonce: number
  r: Hex
  s: Hex
  yParity: 0 | 1
}

export type Eoa7702AuthorizationCheck = { ok: true } | { ok: false; code: string }

const word = /^0x[0-9a-fA-F]{1,64}$/

function quantity(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{1,16}$/.test(value)) return null
  const parsed = BigInt(value)
  return parsed <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(parsed) : null
}

function bytes32(value: unknown): Hex | null {
  if (typeof value !== 'string' || !word.test(value)) return null
  return `0x${value.slice(2).padStart(64, '0').toLowerCase()}`
}

/**
 * Parses the tuple Ambire sends (`{address, chainId, nonce, r, s, v, yParity}`, hex quantities). A
 * `v`, when present, must agree with `yParity` (27/28 or 0/1); anything else is malformed.
 */
export function parseEoa7702Authorization(
  raw: unknown,
): { ok: true; authorization: Eoa7702Authorization } | { ok: false; code: 'AUTH_MALFORMED' } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, code: 'AUTH_MALFORMED' }
  const fields: Record<string, unknown> = { ...raw }
  const target = fields.address
  const chainId = quantity(fields.chainId)
  const nonce = quantity(fields.nonce)
  const r = bytes32(fields.r)
  const s = bytes32(fields.s)
  const yParity = quantity(fields.yParity)
  if (
    typeof target !== 'string' ||
    !isAddress(target, { strict: false }) ||
    chainId === null ||
    nonce === null ||
    r === null ||
    s === null ||
    (yParity !== 0 && yParity !== 1)
  ) {
    return { ok: false, code: 'AUTH_MALFORMED' }
  }
  if (fields.v !== undefined) {
    const v = quantity(fields.v)
    if (v === null || (v !== yParity && v !== yParity + 27)) return { ok: false, code: 'AUTH_MALFORMED' }
  }
  return { ok: true, authorization: { address: getAddress(target), chainId, nonce, r, s, yParity } }
}

/**
 * The checks of an authorization the project would sponsor. Proves only what holds when checked:
 * the tuple is not bound to the UserOperation or the paymaster signature, so execution may still
 * meet another delegation.
 */
export async function verifyEoa7702Authorization(args: {
  authorization: Eoa7702Authorization
  sender: Address
  implementation: Address
  chainId: number
  /** `eth_getTransactionCount(sender, "pending")` read for this request. */
  pendingNonce: number
}): Promise<Eoa7702AuthorizationCheck> {
  const { authorization } = args
  if (!isAddressEqual(authorization.address, args.implementation)) return { ok: false, code: 'AUTH_IMPLEMENTATION_MISMATCH' }
  if (authorization.chainId === 0) return { ok: false, code: 'AUTH_CHAIN_UNIVERSAL' }
  if (authorization.chainId !== args.chainId) return { ok: false, code: 'AUTH_CHAIN_MISMATCH' }
  if (authorization.nonce !== args.pendingNonce) return { ok: false, code: 'AUTH_NONCE_MISMATCH' }
  let signer: Address
  try {
    signer = await recoverAuthorizationAddress({
      authorization: {
        address: authorization.address,
        chainId: authorization.chainId,
        nonce: authorization.nonce,
        r: authorization.r,
        s: authorization.s,
        yParity: authorization.yParity,
      },
    })
  } catch {
    return { ok: false, code: 'AUTH_SIGNATURE_INVALID' }
  }
  return isAddressEqual(signer, args.sender) ? { ok: true } : { ok: false, code: 'AUTH_SIGNER_MISMATCH' }
}
