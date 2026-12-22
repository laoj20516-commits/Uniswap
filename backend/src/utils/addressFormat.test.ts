declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeNull: () => void
}

import { Chain } from '../types/chain.js'
import {
  canonicalizeFixtureAddressString,
  isEvmHexAddress,
  isQuoteResolvableContractAddress,
  isValidIntegratorRecipient,
} from './addressFormat.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'

describe('addressFormat', () => {
  describe('isEvmHexAddress', () => {
    it('accepts strict hex and native sentinel', () => {
      expect(isEvmHexAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')).toBe(true)
      expect(isEvmHexAddress(NATIVE_ADDRESS_FOR_TRADING_API)).toBe(true)
    })
    it('rejects symbols and base58', () => {
      expect(isEvmHexAddress('USDC')).toBe(false)
      expect(isEvmHexAddress('So11111111111111111111111111111111111111112')).toBe(false)
    })
  })

  describe('isQuoteResolvableContractAddress', () => {
    it('accepts ERC-20 hex after native exclusion', () => {
      expect(
        isQuoteResolvableContractAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', Chain.Ethereum),
      ).toBe(true)
    })
    it('rejects native sentinel and symbols', () => {
      expect(isQuoteResolvableContractAddress(NATIVE_ADDRESS_FOR_TRADING_API, Chain.Ethereum)).toBe(
        false,
      )
      expect(isQuoteResolvableContractAddress('ETH', Chain.Ethereum)).toBe(false)
    })
  })

  describe('canonicalizeFixtureAddressString', () => {
    it('lowercases hex including native sentinel (fixture hash stability)', () => {
      const upper = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
      expect(canonicalizeFixtureAddressString(upper)).toBe(upper.toLowerCase())
      expect(canonicalizeFixtureAddressString(NATIVE_ADDRESS_FOR_TRADING_API)).toBe(
        NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase(),
      )
    })
    it('returns null for non-hex', () => {
      expect(canonicalizeFixtureAddressString('ETH')).toBeNull()
    })
  })

  describe('isValidIntegratorRecipient', () => {
    it('accepts non-zero contract', () => {
      expect(isValidIntegratorRecipient('0x0000000000000000000000000000000000000002')).toBe(true)
    })
    it('rejects zero address', () => {
      expect(isValidIntegratorRecipient('0x0000000000000000000000000000000000000000')).toBe(false)
    })
  })
})
