/**
 * EIP-7702 delegation designator helpers (aligned with `isDelegatedEOA` in uniswap package).
 * @see https://eips.ethereum.org/EIPS/eip-7702
 */

const EIP7702_DELEGATION_PREFIX_HEX = 'ef0100'
const EIP7702_DELEGATION_CODE_HEX_LEN = 46
const EIP7702_ADDRESS_HEX_LEN = 40

export function buildEip7702DelegationBytecode(delegateImplementationAddress: string): string {
  const addr = delegateImplementationAddress.toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]{40}$/.test(addr)) {
    throw new Error(`Invalid delegate implementation address: ${delegateImplementationAddress}`)
  }
  return `0x${EIP7702_DELEGATION_PREFIX_HEX}${addr}`
}

/** Returns delegate implementation address if `code` is a 7702 designator; otherwise null. */
export function parseEip7702DelegateFromCode(code: string): string | null {
  if (!code || code === '0x' || code === '0x0') {
    return null
  }
  const hex = code.startsWith('0x') ? code.slice(2).toLowerCase() : code.toLowerCase()
  if (
    hex.length !== EIP7702_DELEGATION_CODE_HEX_LEN ||
    !hex.startsWith(EIP7702_DELEGATION_PREFIX_HEX)
  ) {
    return null
  }
  const addressHex = hex.slice(
    EIP7702_DELEGATION_PREFIX_HEX.length,
    EIP7702_DELEGATION_PREFIX_HEX.length + EIP7702_ADDRESS_HEX_LEN,
  )
  if (addressHex.length !== EIP7702_ADDRESS_HEX_LEN) {
    return null
  }
  return `0x${addressHex}`
}
