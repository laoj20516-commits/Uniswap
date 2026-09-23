import { getAddress } from '@ethersproject/address'

/**
 * Validates an address and returns the parsed (checksummed) version of that address
 * @param address the unchecksummed hex address
 */
export function validateAndParseAddress(address: string): string {
  try {
    return getAddress(address)
  } catch (_error) {
    throw new Error(`${address} is not a valid address.`)
  }
}

// Checks a string starts with 0x, is 42 characters long and contains only hex characters after 0x
const startsWith0xLen42HexRegex = /^0x[0-9a-fA-F]{40}$/
// Solana addresses are base58 encoded, typically 32-44 characters, starting with letters/numbers
const solanaAddressRegex = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * Checks if an address is valid by checking 0x prefix, length === 42 and hex encoding.
 * For Solana addresses (base58), allows base58 encoded strings.
 * @param address the unchecksummed hex address or Solana base58 address
 */
export function checkValidAddress(address: string): string {
  // Check for Ethereum-style address (0x + 40 hex chars)
  if (startsWith0xLen42HexRegex.test(address)) {
    return address
  }

  // Check for Solana-style address (base58, 32-44 chars)
  if (solanaAddressRegex.test(address)) {
    return address
  }

  throw new Error(`${address} is not a valid address.`)
}
