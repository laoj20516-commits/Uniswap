/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: any) => { toBe: (expected: any) => void }

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { applyApiNativeDisplayForWrappedNative } from './tokenDisplayResolver.js'

describe('applyApiNativeDisplayForWrappedNative', () => {
  it('should remap mainnet WETH to native ETH id and labels', () => {
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    const out = applyApiNativeDisplayForWrappedNative(1, weth, { symbol: 'WETH', name: 'Wrapped Ether' })
    expect(out.id.toLowerCase()).toBe(DEFAULT_NATIVE_ADDRESS.toLowerCase())
    expect(out.symbol).toBe('ETH')
    expect(out.name).toBe('Ethereum')
  })

  it('should pass through non-wrapped tokens unchanged', () => {
    const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
    const out = applyApiNativeDisplayForWrappedNative(1, usdc, { symbol: 'USDC', name: 'USD Coin' })
    expect(out.id).toBe(usdc)
    expect(out.symbol).toBe('USDC')
    expect(out.name).toBe('USD Coin')
  })

  it('should match wrapped native when token id uses chain:address form', () => {
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    const out = applyApiNativeDisplayForWrappedNative(1, `ETHEREUM:${weth}`, {
      symbol: 'WETH',
      name: 'Wrapped Ether',
    })
    expect(out.id.toLowerCase()).toBe(DEFAULT_NATIVE_ADDRESS.toLowerCase())
    expect(out.symbol).toBe('ETH')
  })
})
