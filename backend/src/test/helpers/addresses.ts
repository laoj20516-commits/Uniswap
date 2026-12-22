/** Re-export for backend tests — EVM address equality (lowercase-normalized). */
export { areAddressesEqual } from 'utilities/src/addresses/index.js'

/** Map/cache keys for EVM addresses (matches localDataService JSON normalization). */
export function evmAddressLookupKey(address: string): string {
  return address.toLowerCase()
}
