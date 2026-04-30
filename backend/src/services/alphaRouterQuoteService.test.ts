/**
 * alphaRouterQuoteService：SwapRoute → Classic 字段映射；getSwapRouteFromClassicQuote 与 AlphaRouter 集成。
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { CurrencyAmount, Token } from '@laotl5342/sdk-core'
import { AlphaRouter, type SwapRoute } from '@laotl5342/router-sdk'
import { getSwapRouteFromClassicQuote, mapSwapRouteToClassicQuoteFields } from './alphaRouterQuoteService.js'
import { baseClassic } from './swapRouterEncodeService.testFixtures.js'

jest.mock('./quoteService.blockchain.js', () => ({
  getCurrentBlockNumber: jest.fn(() => Promise.resolve('19000000')),
  getGasPrice: jest.fn(() => Promise.resolve(BigNumber.from('25000000000'))),
  estimateGasUsage: jest.fn(() => BigNumber.from(300000)),
}))

jest.mock('./quoteService.addresses.js', () => ({
  getWrappedNativeAddress: jest.fn(() => Promise.resolve('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')),
}))

import * as blockchain from './quoteService.blockchain.js'

const WETH = new Token(1, '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', 18, 'WETH', 'WETH')
const USDC = new Token(1, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 6, 'USDC', 'USDC')

function makeSwapRoute(overrides: Partial<SwapRoute> = {}): SwapRoute {
  const gasPriceWei = CurrencyAmount.fromRawAmount(WETH, '25000000000')
  const gasUsedWei = CurrencyAmount.fromRawAmount(WETH, (300000n * 25000000000n).toString())
  const quoteAmt = CurrencyAmount.fromRawAmount(USDC, '1000000')
  const base: SwapRoute = {
    quote: quoteAmt,
    quoteGasAdjusted: quoteAmt,
    estimatedGasUsed: gasUsedWei,
    estimatedGasUsedQuoteToken: CurrencyAmount.fromRawAmount(USDC, '5000'),
    estimatedGasUsedUSD: CurrencyAmount.fromRawAmount(USDC, '0'),
    gasPriceWei,
    blockNumber: 19000000,
    methodParameters: {
      calldata: '0xdeadbeef',
      value: '0',
      to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45',
    },
    route: [],
    ...overrides,
  }
  return base
}

describe('mapSwapRouteToClassicQuoteFields', () => {
  it('should map gas and methodParameters including to from SwapRoute', () => {
    const mapped = mapSwapRouteToClassicQuoteFields(makeSwapRoute())
    expect(mapped.blockNumber).toBe('19000000')
    expect(mapped.gasPriceWei).toBe('25000000000')
    expect(mapped.gasUseEstimate).toBe('300000')
    expect(mapped.quoteGasAdjusted).toBe('1000000')
    expect(mapped.methodParameters).toEqual({
      calldata: '0xdeadbeef',
      value: '0',
      to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45',
    })
  })

  it('should use SwapRouter02 fallback when methodParameters.to is empty', () => {
    const sr = makeSwapRoute({
      methodParameters: { calldata: '0x', value: '0', to: '  ' },
    })
    const mapped = mapSwapRouteToClassicQuoteFields(sr)
    expect(mapped.methodParameters.to).toBe('0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45')
  })

  it('should treat gasPriceWei zero as gasUseEstimate 0', () => {
    const zeroGasPrice = CurrencyAmount.fromRawAmount(WETH, '0')
    const mapped = mapSwapRouteToClassicQuoteFields(
      makeSwapRoute({
        gasPriceWei: zeroGasPrice,
        estimatedGasUsed: CurrencyAmount.fromRawAmount(WETH, '100'),
      }),
    )
    expect(mapped.gasUseEstimate).toBe('0')
  })
})

describe('getSwapRouteFromClassicQuote', () => {
  beforeEach(() => {
    jest.mocked(blockchain.getCurrentBlockNumber).mockImplementation(() => Promise.resolve('19000000'))
    jest.mocked(blockchain.getGasPrice).mockImplementation(() => Promise.resolve(BigNumber.from('25000000000')))
    jest.mocked(blockchain.estimateGasUsage).mockImplementation(() => BigNumber.from(300000))
  })

  const classic = baseClassic()

  it('should return null when gas estimate is not positive', async () => {
    jest.mocked(blockchain.estimateGasUsage).mockImplementationOnce(() => BigNumber.from(0))
    expect(await getSwapRouteFromClassicQuote(classic)).toBeNull()
  })

  it('should return SwapRoute with methodParameters.to from AlphaRouter', async () => {
    const route = await getSwapRouteFromClassicQuote(classic)
    expect(route).not.toBeNull()
    expect(route?.methodParameters?.calldata).toMatch(/^0x[0-9a-f]+$/i)
    expect(route?.methodParameters?.to).toMatch(/^0x[a-fA-F0-9]{40}$/)
    expect(route?.blockNumber).toBe(19000000)
  })

  it('should return null when route cannot build a trade', async () => {
    const bad = { ...classic, route: [] }
    expect(await getSwapRouteFromClassicQuote(bad)).toBeNull()
  })

  it('should return null when AlphaRouter.routeWithTrade throws', async () => {
    const spy = jest.spyOn(AlphaRouter.prototype, 'routeWithTrade').mockRejectedValueOnce(new Error('encode failed'))
    expect(await getSwapRouteFromClassicQuote(classic)).toBeNull()
    spy.mockRestore()
  })
})
