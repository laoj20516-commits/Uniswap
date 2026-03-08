/**
 * Address validation and normalization: unified in utilities.
 * Re-export from utilities so uniswap/wallet can keep existing import paths.
 * Uniswap uses skipSolanaCheck=true (multi-chain).
 */
import {
  AddressStringFormat,
  areAddressesEqual as areAddressesEqualUtil,
  asAddress,
  ensureLeading0x,
  getValidAddress as getValidAddressUtil,
  isSolanaAddress,
  normalizeAddress,
} from 'utilities/src/addresses'

export { asAddress, ensureLeading0x, isSolanaAddress, normalizeAddress }
export { AddressStringFormat }

export function getValidAddress(
  address: Maybe<string>,
  withChecksum = false,
  log = true,
): Nullable<Address> {
  return getValidAddressUtil(address, withChecksum, log, true)
}

export function areAddressesEqual(a1: Maybe<Address>, a2: Maybe<Address>): boolean {
  return areAddressesEqualUtil(a1, a2)
}

/**
 * Replaces any instance of 'x' in address with zero-width-space (Inter font fix).
 */
export function sanitizeAddressText(address?: string): Maybe<string> {
  const zws = '\u200b'
  return address?.replace('x', `x${zws}`)
}
