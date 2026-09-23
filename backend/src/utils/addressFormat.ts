/**
 * Lightweight EVM address format helpers (no logger / env / chainAddresses imports).
 *
 * - {@link isEvmHexAddress}: strict `0x` + 40 hex (includes Trading API native sentinel).
 * - {@link isQuoteResolvableContractAddress}: contract/mint ref, not symbol or native placeholder.
 * - {@link canonicalizeFixtureAddressString}: fixture hash canonicalization (lowercase hex).
 * - {@link isValidIntegratorRecipient}: non-zero EVM contract (viem; safe for config/env load).
 */
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'
import {
  isEvmNativeTokenAddressForFormat,
} from '../constants/addressSentinels.js'
import { getAddress, isAddress, zeroAddress } from 'viem'

const EVM_HEX_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/i
const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** Strict EVM hex address (`0x` + 40 hex chars). Includes `0x000…` native sentinel. */
export function isEvmHexAddress(value: string): boolean {
  return typeof value === 'string' && EVM_HEX_ADDRESS_RE.test(value.trim())
}

/**
 * After {@link isNativeTokenAddress} (validation.ts), true when the ref should resolve as ERC-20 / mint, not a symbol.
 */
export function isQuoteResolvableContractAddress(address: string, chain?: Chain): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  const chainForCheck = chain ?? ChainEnum.Ethereum
  if (chainForCheck === ChainEnum.Solana) {
    if (isEvmNativeTokenAddressForFormat(address, chainForCheck)) {
      return false
    }
    return SOLANA_BASE58_RE.test(address)
  }
  if (!isEvmHexAddress(address)) {
    return false
  }
  return !isEvmNativeTokenAddressForFormat(address, chainForCheck)
}

/** Lowercase any `0x`+40hex string for stable fixture hashing (includes native sentinel). */
export function canonicalizeFixtureAddressString(value: string): string | null {
  if (!isEvmHexAddress(value)) {
    return null
  }
  return value.trim().toLowerCase()
}

/** Integrator fee recipient: checksummed EVM contract, not zero address (viem; no validation.ts import). */
export function isValidIntegratorRecipient(address: string): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  if (!isAddress(address)) {
    return false
  }
  return getAddress(address).toLowerCase() !== zeroAddress
}
