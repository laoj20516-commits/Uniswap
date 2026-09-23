/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Mock `localDataServicePools` + 静态 import multihop/routeUtils；CommonJS Jest。
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import JSBI from 'jsbi'
import { Token as UniToken } from '@uniswap/sdk-core'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { TradeType } from '@laotl5342/sdk-core'
import { LocalGraphRouteProvider } from '@laotl5342/router-sdk'

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

jest.mock('../graphql/services/localDataServicePools.js', () => ({
  getLocalPoolsForTokenPair: jest.fn(),
  getLocalPoolsByChainId: jest.fn(),
}))

import { clearCache } from '../graphql/utils/graphQLcache.js'
import { clearLocalGraphPoolCache } from './quoteService.multihop.js'
import { clearQuoteServiceConfigCache } from './config/quoteServiceConfig.js'
import * as pools from '../graphql/services/localDataServicePools.js'
import { loadLocalPoolsFixture } from '../graphql/services/localPoolsFixture.js'
import { buildRouteAndQuote } from './quoteService.routeUtils.js'

const mockGetLocalPoolsByChainId = pools.getLocalPoolsByChainId as jest.MockedFunction<
  typeof pools.getLocalPoolsByChainId
>
const mockGetLocalPoolsForTokenPair = pools.getLocalPoolsForTokenPair as jest.MockedFunction<
  typeof pools.getLocalPoolsForTokenPair
>

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const DAI_MAINNET = '0x6b175474e89094c44da98b954eedeac495271d0f'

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

describe('quoteService.multihop - v4 trade conversion', () => {
  let getRouteSpy: any

  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
    mockGetLocalPoolsForTokenPair.mockReset()
    delete process.env.QUOTE_SERVICE_ENABLE_ROUTE_CACHE

    getRouteSpy = jest.spyOn(LocalGraphRouteProvider.prototype as any, 'getRoute')
  })

  it('should convert provider V4 trade into classic v4-pool hops (local mixed closed loop)', async () => {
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

    const tokenInAmt = {
      quotient: { toString: () => '1000000000000000000' },
      currency: { address: WETH_MAINNET, decimals: 18, symbol: 'WETH', wrapped: true },
      wrapped: {
        quotient: { toString: () => '1000000000000000000' },
        currency: { address: WETH_MAINNET, decimals: 18, symbol: 'WETH' },
      },
    }
    const tokenOutAmt = {
      quotient: { toString: () => '1000000' },
      currency: { address: USDC_MAINNET, decimals: 6, symbol: 'USDC', wrapped: true },
      wrapped: {
        quotient: { toString: () => '1000000' },
        currency: { address: USDC_MAINNET, decimals: 6, symbol: 'USDC' },
      },
    }

    jest.spyOn(v4Pool, 'getOutputAmount').mockResolvedValue([
      {
        quotient: { toString: () => '1000000' },
        currency: { address: USDC_MAINNET, decimals: 6, symbol: 'USDC' },
        wrapped: tokenOutAmt.wrapped,
      },
    ] as any)

    getRouteSpy.mockResolvedValue({
      tradeType: TradeType.EXACT_INPUT,
      swaps: [{ route: { pools: [v4Pool] } }],
      inputAmount: tokenInAmt,
      outputAmount: tokenOutAmt,
    })

    mockGetLocalPoolsForTokenPair.mockReturnValue([])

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
    expect(result.route[0]).toHaveLength(1)
    expect(result.route[0][0].type).toBe('v4-pool')
    expect(result.quote === '0').toBe(false)
    expect(getRouteSpy).toHaveBeenCalled()
  })
})
