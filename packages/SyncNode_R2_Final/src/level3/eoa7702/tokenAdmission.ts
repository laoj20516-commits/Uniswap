import { getAddress, isAddressEqual, keccak256, slice, type Address, type Hex } from 'viem'

/** `bytes32(uint256(keccak256('eip1967.proxy.implementation')) - 1)` */
export const EIP1967_IMPLEMENTATION_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'

/**
 * A token admitted to the EOA path (D6 option A): `approve` either writes the requested allowance and
 * returns true (or nothing), or reverts — proven on this exact runtime by `admissionEvidence`.
 */
export interface Eoa7702AdmittedToken {
  chainId: number
  address: Address
  runtimeCodeHash: Hex
  approveSemantics: 'REVERTS_ON_FAILURE'
  /** Foundry test proving the semantics on the registered runtime. */
  admissionEvidence: string
  reviewedAt: string
  /** Present only for proxies: the reviewed implementation and its upgrade risk. */
  proxy: null | {
    kind: 'EIP1967'
    implementation: Address
    implementationCodeHash: Hex
    upgradeRiskReview: string
  }
}

export interface Eoa7702TokenReads {
  getCode(address: Address): Promise<Hex | undefined>
  getStorageAt(address: Address, slot: Hex): Promise<Hex | undefined>
}

export function findAdmittedToken(
  tokens: readonly Eoa7702AdmittedToken[],
  chainId: number,
  token: Address,
): Eoa7702AdmittedToken | null {
  return tokens.find((entry) => entry.chainId === chainId && isAddressEqual(entry.address, token)) ?? null
}

function codeHash(code: Hex | undefined): Hex | null {
  return code === undefined || code === '0x' ? null : keccak256(code)
}

/** The token's code (and, for a proxy, its current implementation and that code) still match the admission. */
export async function verifyAdmittedTokenOnChain(
  entry: Eoa7702AdmittedToken,
  reads: Eoa7702TokenReads,
): Promise<{ ok: true } | { ok: false; code: string }> {
  if (codeHash(await reads.getCode(entry.address))?.toLowerCase() !== entry.runtimeCodeHash.toLowerCase())
    return { ok: false, code: 'TOKEN_CODE_MISMATCH' }
  if (entry.proxy === null) return { ok: true }
  const slot = await reads.getStorageAt(entry.address, EIP1967_IMPLEMENTATION_SLOT)
  if (slot === undefined || !/^0x[0-9a-fA-F]{64}$/.test(slot)) return { ok: false, code: 'TOKEN_PROXY_UNREADABLE' }
  const implementation = getAddress(slice(slot, 12, 32))
  if (!isAddressEqual(implementation, entry.proxy.implementation)) return { ok: false, code: 'TOKEN_PROXY_IMPLEMENTATION_CHANGED' }
  if (codeHash(await reads.getCode(implementation))?.toLowerCase() !== entry.proxy.implementationCodeHash.toLowerCase())
    return { ok: false, code: 'TOKEN_IMPLEMENTATION_CODE_MISMATCH' }
  return { ok: true }
}

/**
 * Issuance-time admission: the Policy token must be admitted for this chain and still verify on chain.
 * Returns the runtime code hash to pin in the plan; throws a refusal code otherwise.
 */
export async function assertEoa7702TokenAdmitted(args: {
  tokens: readonly Eoa7702AdmittedToken[]
  chainId: number
  token: Address
  reads: Eoa7702TokenReads
}): Promise<Hex> {
  const entry = findAdmittedToken(args.tokens, args.chainId, args.token)
  if (entry === null) throw new Error('TOKEN_NOT_ADMITTED')
  const check = await verifyAdmittedTokenOnChain(entry, args.reads)
  if (!check.ok) throw new Error(check.code)
  return entry.runtimeCodeHash
}
