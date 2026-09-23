/**
 * UniswapX orderInfo.input.token must use wrapped native (WETH), not Trading API 0x000…0.
 * Frontend: transformTradingApiResponseToTrade compares vs currencyIn.wrapped.address.
 *
 * 运行：yarn test --testPathPattern=quoteService\\.orderUtils\\.uniswapxNative
 */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
}

import { AddressZero } from '@ethersproject/constants'
import { NATIVE_ADDRESS_FOR_TRADING_API, DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import {
  resolveUniswapXOrderTokenAddress,
  resolveUniswapXOrderOutputTokenAddress,
} from './quoteService.orderUtils.js'

const MAINNET_WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const MAINNET_USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

describe('resolveUniswapXOrderTokenAddress', () => {
  it('should map Trading API native zero address to WETH on mainnet', async () => {
    const resolved = await resolveUniswapXOrderTokenAddress(1, NATIVE_ADDRESS_FOR_TRADING_API)
    expect(resolved.toLowerCase()).toBe(MAINNET_WETH.toLowerCase())
  })

  it('should map AddressZero to WETH on mainnet', async () => {
    const resolved = await resolveUniswapXOrderTokenAddress(1, AddressZero)
    expect(resolved.toLowerCase()).toBe(MAINNET_WETH.toLowerCase())
  })

  it('should leave ERC20 token addresses unchanged', async () => {
    const resolved = await resolveUniswapXOrderTokenAddress(1, MAINNET_USDC)
    expect(resolved).toBe(MAINNET_USDC)
  })

  it('should leave already-wrapped WETH unchanged', async () => {
    const resolved = await resolveUniswapXOrderTokenAddress(1, MAINNET_WETH)
    expect(resolved).toBe(MAINNET_WETH)
  })
})

describe('resolveUniswapXOrderOutputTokenAddress', () => {
  it('should pin 0xeeee native placeholder to Trading API 0x000…0', () => {
    expect(resolveUniswapXOrderOutputTokenAddress(DEFAULT_NATIVE_ADDRESS)).toBe(
      NATIVE_ADDRESS_FOR_TRADING_API,
    )
  })

  it('should leave ERC20 output unchanged', () => {
    expect(resolveUniswapXOrderOutputTokenAddress(MAINNET_USDC)).toBe(MAINNET_USDC)
  })
})
