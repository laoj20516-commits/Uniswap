declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeTruthy: () => void
  toBeNull: () => void
  not: {
    toBeNull: () => void
  }
}

import { Chain } from '../../types/chain.js'
import { NATIVE_ADDRESS_FOR_TRADING_API, getNativeAddress } from '../../constants/chainAddresses.js'
import {
  getChainId,
  isNativeCurrency,
  isNativeByChainAndAddress,
  currencyFromChainIdAndAddress,
} from './currencyResolver.js'

function expectNativeConsistency(address: string | null | undefined): void {
  const chain = Chain.Ethereum
  const chainId = getChainId(chain)

  expect(isNativeByChainAndAddress(chainId, address)).toBe(true)

  const currency = currencyFromChainIdAndAddress(chainId, address)
  expect(currency).not.toBeNull()
  expect(currency && isNativeCurrency(currency)).toBe(true)
}

describe('currencyResolver native consistency', () => {
  it('treats 0x0000 trading-api native address as native in both checks', () => {
    expectNativeConsistency(NATIVE_ADDRESS_FOR_TRADING_API)
  })

  it('treats NATIVE placeholder as native in both checks', () => {
    expectNativeConsistency('NATIVE')
  })

  it('treats empty string as native in both checks', () => {
    expectNativeConsistency('')
  })

  it('treats chain native address as native in both checks', () => {
    expectNativeConsistency(getNativeAddress(Chain.Ethereum))
  })

  it('Solana: empty address is native by chain+address but sdk path may return null (Token.standard must not default to ERC20)', () => {
    const chainId = getChainId(Chain.Solana)
    expect(isNativeByChainAndAddress(chainId, '')).toBe(true)
    expect(currencyFromChainIdAndAddress(chainId, '')).toBeNull()
  })
})
