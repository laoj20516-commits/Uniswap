import { domainSeparator, getAddress, keccak256, numberToHex, type Address, type Hex } from 'viem'

/**
 * Runtime layout of `contracts/level3/Level3PolicySpender.sol` as compiled by this repo's foundry
 * profile (solc 0.8.26, optimizer 200 runs, cancun): `deployedBytecode.immutableReferences` of the
 * forge artifact, i.e. the byte offsets where the compiler writes each immutable (32 bytes each).
 * `tests/policySpenderLayout.test.ts` checks these against `out/` when the artifact is built.
 */
export const LEVEL3_POLICY_SPENDER_RUNTIME_BYTES = 7643
export const LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS = {
  POLICY_HASH: [662, 1526, 2813, 3491],
  _CACHED_CHAIN_ID: [976],
  _CACHED_DOMAIN_SEPARATOR: [1188],
} as const
/** keccak256 of the compiled runtime with every immutable reference zeroed. */
export const LEVEL3_POLICY_SPENDER_TEMPLATE_HASH: Hex = '0x23b2d6c85f019ce4ce4a4fa851a6f615e3a86ea35abf6155aa3b5a62b2055a1f'

type ImmutableName = keyof typeof LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS

export function level3PolicySpenderDomainSeparator(chainId: number, spender: Address): Hex {
  return domainSeparator({ domain: { name: 'Level3PolicySpender', version: '1', chainId, verifyingContract: getAddress(spender) } })
}

/**
 * Checks a deployed spender's runtime against the compiled layout: exact length, the expected value
 * at every immutable offset (POLICY_HASH, chain id, the domain separator of this address), and the
 * template hash after zeroing exactly those offsets. Nothing outside the offsets is touched.
 */
export function verifyLevel3PolicySpenderCode(
  code: Hex | undefined,
  expected: { policyHash: Hex; chainId: number; spender: Address },
): { ok: true; codeHash: Hex; templateHash: Hex } | { ok: false; errors: string[] } {
  if (code === undefined || code === '0x') return { ok: false, errors: ['SPENDER_NOT_DEPLOYED'] }
  const body = code.slice(2).toLowerCase()
  if (body.length !== LEVEL3_POLICY_SPENDER_RUNTIME_BYTES * 2) return { ok: false, errors: ['SPENDER_CODE_LENGTH_MISMATCH'] }
  const values: Record<ImmutableName, Hex> = {
    POLICY_HASH: expected.policyHash,
    _CACHED_CHAIN_ID: numberToHex(expected.chainId, { size: 32 }),
    _CACHED_DOMAIN_SEPARATOR: level3PolicySpenderDomainSeparator(expected.chainId, expected.spender),
  }
  const errors: string[] = []
  const zeroed = body.split('')
  for (const name of Object.keys(LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS) as ImmutableName[]) {
    const want = values[name].slice(2).toLowerCase()
    for (const offset of LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS[name]) {
      if (body.slice(offset * 2, offset * 2 + 64) !== want) errors.push(`SPENDER_IMMUTABLE_MISMATCH:${name}@${offset}`)
      zeroed.fill('0', offset * 2, offset * 2 + 64)
    }
  }
  const templateHash = keccak256(`0x${zeroed.join('')}`)
  if (templateHash !== LEVEL3_POLICY_SPENDER_TEMPLATE_HASH) errors.push('SPENDER_CODE_TEMPLATE_MISMATCH')
  return errors.length > 0 ? { ok: false, errors } : { ok: true, codeHash: keccak256(code), templateHash }
}
