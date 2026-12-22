/**
 * Native / EVM address sentinels without importing config/env (safe for addressFormat + env bootstrap).
 * Keep in sync with {@link DEFAULT_NATIVE_ADDRESS} and related exports in chainAddresses.ts.
 */
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'

export const DEFAULT_NATIVE_ADDRESS = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' as const
export const NATIVE_ADDRESS_FOR_TRADING_API = '0x0000000000000000000000000000000000000000' as const
export const SOLANA_WRAPPED_SOL_ADDRESS = 'So11111111111111111111111111111111111111112' as const
export const NATIVE_CHAIN_ID = 'NATIVE' as const

const NATIVE_ADDRESSES_BY_CHAIN: Partial<Record<Chain, string>> = {
  [ChainEnum.Polygon]: '0x0000000000000000000000000000000000001010',
  [ChainEnum.Celo]: '0x471ece3750da237f93b8e339c536989b8978a438',
  [ChainEnum.Bnb]: '0xb8c77482e45f1f44de1745f52c74426c631bdd52',
  [ChainEnum.Solana]: SOLANA_WRAPPED_SOL_ADDRESS,
}

export function getNativeAddressForFormat(chain: Chain): string {
  return NATIVE_ADDRESSES_BY_CHAIN[chain] ?? DEFAULT_NATIVE_ADDRESS
}

export function isNativePlaceholder(value: string | null | undefined): boolean {
  if (!value) {
    return false
  }
  const lower = String(value).trim().toLowerCase()
  if (lower === NATIVE_CHAIN_ID.toLowerCase()) {
    return true
  }
  if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase()) {
    return true
  }
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return true
  }
  return false
}

export function isEvmNativeTokenAddressForFormat(address: string, chain?: Chain): boolean {
  if (!address) {
    return false
  }
  if (chain === ChainEnum.Solana) {
    return (
      address === SOLANA_WRAPPED_SOL_ADDRESS ||
      address.toLowerCase() === SOLANA_WRAPPED_SOL_ADDRESS.toLowerCase()
    )
  }
  if (isNativePlaceholder(address)) {
    return true
  }
  const lower = address.toLowerCase()
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return true
  }
  if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase()) {
    return true
  }
  const chainSpecific = chain ? getNativeAddressForFormat(chain) : null
  return !!(chainSpecific && lower === chainSpecific.toLowerCase())
}
