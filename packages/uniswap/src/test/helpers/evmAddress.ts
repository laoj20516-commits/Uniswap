import { getAddress } from '@ethersproject/address'

/**
 * Uniswap assets repo paths and GraphQL `currencyIdToGraphQLAddress` use lowercase hex.
 * Use for logo URLs and API fixture expectations — not for sdk-core `Token` equality.
 */
export function lowercaseEvmAddress(address: string): string {
  return address.toLowerCase()
}

/** EIP-55 address (sdk-core default for EVM `Token` when `bypassChecksum` is false). */
export function checksummedEvmAddress(address: string): string {
  return getAddress(address.toLowerCase())
}
