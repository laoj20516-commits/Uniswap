import { Address, getAddress, isAddress } from 'viem'

/**
 * Used to safely convert a `string` to the viem `Address` type, or convert `string | undefined` to `Address | undefined`.
 *
 * This function performs proper address validation and checksum formatting.
 * It should be used when addresses need to be passed to wagmi hooks which require the viem Address type.
 */
export function assume0xAddress(address: string): Address
export function assume0xAddress(address: string | undefined): Address | undefined
export function assume0xAddress(address: string | undefined): Address | undefined {
  if (!address) {
    return undefined
  }
  return isAddress(address) ? getAddress(address) : undefined
}
