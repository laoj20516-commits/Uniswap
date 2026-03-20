/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const expect: any
declare const jest: {
  fn: () => any
  mock: (moduleName: string, factory: () => any) => void
  spyOn: (object: any, methodName: string) => any
}

import JSBI from 'jsbi'
import { Token as UniToken } from '@uniswap/sdk-core'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { TradeType } from '@laotl5342/sdk-core'
import { LocalGraphRouteProvider } from '@laotl5342/router-sdk'

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const DAI_MAINNET = '0x6b175474e89094c44da98b954eedeac495271d0f'

// V4 pool 只用于触发 `instanceof V4Pool` 分支；后续不需要真实的 swap 计算。
const uniToken0 = new UniToken(1, '0x0000000000000000000000000000000000000001', 18, 'T0', 'Token0')
const uniToken1 = new UniToken(1, '0x0000000000000000000000000000000000000002', 18, 'T1', 'Token1')
const v4Pool = new V4Pool(
  uniToken0,
  uniToken1,
  3000,
  60,
  '0x0000000000000000000000000000000000000000',
  JSBI.BigInt('79228162514264337593543950336'),
  JSBI.BigInt('1000000000000000000'),
  0
)

// We'll spy on LocalGraphRouteProvider.prototype.getRoute so the mock applies reliably in ESM.
const mockGetRoute = jest.fn()

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalPoolsByChainId: jest.fn(),
  getLocalPoolsForTokenPair: jest.fn(),
}))

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import { clearCache } from '../graphql/utils/graphQLcache.js'
import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from '../graphql/services/localDataService.js'
import { clearLocalGraphPoolCache } from './quoteService.multihop.js'
import { buildRouteAndQuote } from './quoteService.routeUtils.js'
import { clearQuoteServiceConfigCache } from './config/quoteServiceConfig.js'

const mockGetLocalPoolsByChainId = getLocalPoolsByChainId as any
const mockGetLocalPoolsForTokenPair = getLocalPoolsForTokenPair as any

function makeV2Pool(
  token0: { address: string; symbol: string; name: string; decimals: number | string },
  token1: { address: string; symbol: string; name: string; decimals: number | string },
  reserve0: string,
  reserve1: string
): any {
  return {
    id: `${token0.address}-${token1.address}-v2`,
    protocolVersion: 'V2',
    token0,
    token1,
    reserve0,
    reserve1,
    reserveUSD: '1000000',
    totalValueLockedUSD: '1000000',
  }
}

describe('quoteService.multihop - v4 trade fallback', () => {
  let getRouteSpy: any

  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetRoute.mockReset()
    delete process.env.QUOTE_SERVICE_ENABLE_ROUTE_CACHE

    // Ensure provider.getRoute returns a trade that contains a V4 pool
    // (this triggers the new "遇到 V4Pool 直接 return []" logic).
    getRouteSpy = jest.spyOn(LocalGraphRouteProvider.prototype as any, 'getRoute')
  })

  it('returns empty legacy route when provider trade contains V4Pool, then falls back to legacy BFS', async () => {
    // provider-side graph pools must be non-empty, otherwise findMultiHopRouteWithProvider returns early.
    const wethDai = makeV2Pool(
      { address: WETH_MAINNET, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      '100.0',
      '200000.0'
    )
    const daiUsdc = makeV2Pool(
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      { address: USDC_MAINNET, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      '200000.0',
      '200000.0'
    )
    mockGetLocalPoolsByChainId.mockReturnValue([wethDai, daiUsdc])

    // provider returns a trade that contains a V4 pool -> buildLegacyRouteFromTrade returns []
    getRouteSpy.mockResolvedValue({
      tradeType: TradeType.EXACT_INPUT,
      swaps: [{ route: { pools: [v4Pool] } }],
    })

    // legacy BFS should still be able to find a 2-hop V2/V2 route for native -> USDC via WETH+DAI
    mockGetLocalPoolsForTokenPair.mockImplementation((chainId: number, tokenA: string, tokenB: string) => {
      const a = tokenA.toLowerCase()
      const b = tokenB.toLowerCase()
      const native = DEFAULT_NATIVE_ADDRESS.toLowerCase()
      const weth = WETH_MAINNET.toLowerCase()
      const usdc = USDC_MAINNET.toLowerCase()
      const dai = DAI_MAINNET.toLowerCase()
      const pair = [a, b].sort().join(',')
      if (chainId !== 1) return []
      if (pair === [native, usdc].sort().join(',') || pair === [weth, usdc].sort().join(',')) return []
      if (pair === [native, dai].sort().join(',') || pair === [weth, dai].sort().join(',')) return [wethDai]
      if (pair === [dai, usdc].sort().join(',')) return [daiUsdc]
      return []
    })

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      DEFAULT_NATIVE_ADDRESS,
      1,
      18,
      'ETH',
      USDC_MAINNET,
      1,
      6,
      'USDC',
      '1000000000000000000',
      true,
      false
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0]).toHaveLength(2)
    expect(result.route[0].map((hop: { type: string }) => hop.type)).toEqual(['v2-pool', 'v2-pool'])
    expect(result.quote === '0').toBe(false)

    // Confirm the provider path executed.
    expect(getRouteSpy).toHaveBeenCalled()
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
  })
})

