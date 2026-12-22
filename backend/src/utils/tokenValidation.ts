/**
 * Token Validation Utilities - Thin wrapper around @laotl5342/sdk-core
 *
 * Centralizes token/address validation using sdk-core's validateAndParseAddress and checkValidAddress.
 * Provides Chain ↔ ChainId mapping and WETH9-based wrapped native address lookup for sdk-core supported chains.
 *
 * ## Design
 * - Uses sdk-core for: EVM/Solana address format validation, WETH9 addresses (when chainId in sdk-core)
 * - Delegates to chainAddresses for: Chain↔ChainId mapping, native addresses, stablecoin symbols, parseCurrency
 * - Fallback: For chains not in sdk-core WETH9 (e.g. ZkSync, World Chain, Solana), uses chainAddresses
 *
 * @module utils/tokenValidation
 */

import {
  validateAndParseAddress,
  checkValidAddress,
  WETH9,
  ChainId as SdkChainId,
} from '@laotl5342/sdk-core'
import type { Chain } from '../types/chain.js'
import type { Maybe, Nullable } from '../constants/chainAddresses.js'
import {
  CHAIN_ID_TO_CHAIN,
  CHAIN_TO_CHAIN_ID,
  getChainId as getChainIdFromChain,
  getChainFromChainId as getChainFromChainIdBackend,
  getWrappedNativeAddressByChain,
} from '../constants/chainAddresses.js'

// ============================================================================
// Chain ↔ ChainId Mapping (delegate to chainAddresses - single source of truth)
// ============================================================================

/** ChainId set supported by sdk-core WETH9 */
const SDK_WETH9_CHAIN_IDS = new Set<number>(Object.keys(WETH9).map(Number))

/**
 * Get chainId from Chain enum
 * @param chain - GraphQL Chain enum (e.g. 'ETHEREUM', 'ARBITRUM')
 */
export function getChainId(chain: Chain): number {
  return getChainIdFromChain(chain)
}

/**
 * Get Chain enum from chainId
 * @param chainId - Numeric chain ID
 * @returns Chain enum or null if not found
 */
export function getChainFromChainId(chainId: number): Chain | null {
  return getChainFromChainIdBackend(chainId)
}

/**
 * Check if chainId is supported by sdk-core WETH9
 */
export function isSdkWeth9Chain(chainId: number): boolean {
  return SDK_WETH9_CHAIN_IDS.has(chainId)
}

// ============================================================================
// Address Validation (sdk-core)
// ============================================================================

/**
 * Validate EVM address and return checksummed form.
 * Uses sdk-core validateAndParseAddress (@ethersproject/address getAddress).
 * @throws Error if address is invalid
 */
export function validateEVMAddress(address: string): string {
  return validateAndParseAddress(address)
}

/**
 * Check if address is valid (EVM 0x+40 hex or Solana base58).
 * Uses sdk-core checkValidAddress - does not throw, returns true/false.
 */
export function isValidTokenAddress(address: string): boolean {
  if (!address || typeof address !== 'string') {return false}
  try {
    checkValidAddress(address.trim())
    return true
  } catch {
    return false
  }
}

/**
 * Validate and normalize token address.
 * - EVM: returns checksummed address via validateAndParseAddress
 * - Solana: returns address if checkValidAddress passes (base58 format)
 * @throws Error if address is invalid
 */
export function validateTokenAddress(address: string): string {
  if (!address || typeof address !== 'string') {
    throw new Error('Address must be a non-empty string')
  }
  return checkValidAddress(address.trim())
}

/**
 * Try to validate address; returns normalized address or null on failure.
 */
export function tryValidateEVMAddress(address: Maybe<string>): Nullable<string> {
  if (!address || typeof address !== 'string') {return null}
  try {
    return validateAndParseAddress(address.trim())
  } catch {
    return null
  }
}

/**
 * Try to validate token address (EVM or Solana); returns address or null on failure.
 */
export function tryValidateTokenAddress(address: Maybe<string>): Nullable<string> {
  if (!address || typeof address !== 'string') {return null}
  try {
    return checkValidAddress(address.trim())
  } catch {
    return null
  }
}

// ============================================================================
// Wrapped Native Address (sdk-core WETH9 when available, else chainAddresses)
// ============================================================================

/**
 * Get wrapped native token address for a chain.
 * Prefers sdk-core WETH9[chainId] when chainId is in sdk-core; otherwise uses chainAddresses.
 * Solana (101) is not in WETH9; use chainAddresses for Solana.
 *
 * @param chainOrChainId - Chain enum or numeric chainId
 * @returns Wrapped native address (lowercase for EVM), or null if not found
 */
export function getWrappedNativeAddress(chainOrChainId: Chain | number): string | null {
  const chainId = (() => {
    if (typeof chainOrChainId === 'number') {
      return chainOrChainId
    }
    try {
      return getChainIdFromChain(chainOrChainId)
    } catch {
      return undefined
    }
  })()

  if (chainId === undefined) {return null}

  // Prefer sdk-core WETH9 when available
  const weth9 = WETH9[chainId as keyof typeof WETH9]
  if (weth9?.address) {
    return weth9.address.toLowerCase()
  }

  // Fallback to chainAddresses (covers Solana, ZkSync, World Chain, etc.)
  const chain = typeof chainOrChainId === 'number'
    ? getChainFromChainIdBackend(chainOrChainId)
    : chainOrChainId
  if (chain) {
    return getWrappedNativeAddressByChain(chain)
  }
  return null
}

/**
 * Get WETH9 token info (address, decimals, symbol, name) for chainId when available.
 * Returns null for chains not in sdk-core WETH9.
 */
export function getWeth9ForChainId(chainId: number): {
  address: string
  decimals: number
  symbol: string
  name: string
} | null {
  const weth9 = WETH9[chainId as keyof typeof WETH9]
  if (!weth9) {return null}
  return {
    address: weth9.address,
    decimals: weth9.decimals,
    symbol: weth9.symbol ?? 'WETH',
    name: weth9.name ?? 'Wrapped Ether',
  }
}

// ============================================================================
// Re-exports (for convenience)
// ============================================================================

export { validateAndParseAddress, checkValidAddress, WETH9, SdkChainId }
export { CHAIN_ID_TO_CHAIN, CHAIN_TO_CHAIN_ID }
