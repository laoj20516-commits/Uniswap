/**
 * Unit tests for sanitizeRouteTokenDecimals.
 * Covers native token handling, stablecoin decimals correction, and V2/V3/V4 pool shapes.
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
  toHaveLength: (expected: number) => void
  toStrictEqual: (expected: unknown) => void
}

import { sanitizeRouteTokenDecimals } from './quoteService.routeUtils.js'
import type { V3PoolInRoute, V2PoolInRoute, V4PoolInRoute } from './quoteService.types.js'
import {
  DEFAULT_NATIVE_ADDRESS,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import { DEFAULT_ERC20_DECIMALS } from '../constants/tokenKeys.js'

const CHAIN_ID_MAINNET = 1
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const RANDOM_TOKEN = '0x1234567890123456789012345678901234567890'

function makeV3Pool(
  tokenIn: { address: string; chainId: number; symbol: string; decimals: string },
  tokenOut: { address: string; chainId: number; symbol: string; decimals: string }
): V3PoolInRoute {
  return {
    type: 'v3-pool',
    tokenIn: { ...tokenIn },
    tokenOut: { ...tokenOut },
    sqrtRatioX96: '79228162514264337593543950336',
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    fee: '3000',
  }
}

function makeV2Pool(
  tokenIn: { address: string; chainId: number; symbol: string; decimals: string },
  tokenOut: { address: string; chainId: number; symbol: string; decimals: string }
): V2PoolInRoute {
  return {
    type: 'v2-pool',
    tokenIn: { ...tokenIn },
    tokenOut: { ...tokenOut },
    reserve0: {
      token: { ...tokenIn },
      quotient: '1000000000000000000',
    },
    reserve1: {
      token: { ...tokenOut },
      quotient: '2000000000',
    },
  }
}

function makeV4Pool(
  tokenIn: { address: string; chainId: number; symbol: string; decimals: string },
  tokenOut: { address: string; chainId: number; symbol: string; decimals: string }
): V4PoolInRoute {
  return {
    type: 'v4-pool',
    address: '0x' + 'ab'.repeat(32),
    tokenIn: { ...tokenIn },
    tokenOut: { ...tokenOut },
    sqrtRatioX96: '79228162514264337593543950336',
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    fee: '3000',
    tickSpacing: '60',
    hooks: '0x0000000000000000000000000000000000000000',
  }
}

describe('sanitizeRouteTokenDecimals', () => {
  it('leaves native token (NATIVE_ADDRESS_FOR_TRADING_API 0x0000) decimals unchanged', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: NATIVE_ADDRESS_FOR_TRADING_API,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'ETH',
            decimals: '18',
          },
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '6',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    expect(out).toHaveLength(1)
    expect(out[0]).toHaveLength(1)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe('18')
    expect(pool.tokenOut.decimals).toBe('6')
  })

  it('leaves native token (DEFAULT_NATIVE_ADDRESS 0xeeee) decimals unchanged', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: DEFAULT_NATIVE_ADDRESS,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'ETH',
            decimals: '18',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe('18')
    expect(pool.tokenOut.decimals).toBe('18')
  })

  it('leaves token with empty address decimals unchanged', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: '',
            chainId: CHAIN_ID_MAINNET,
            symbol: 'ETH',
            decimals: '18',
          },
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '6',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe('18')
    expect(pool.tokenOut.decimals).toBe('6')
  })

  it('fixes USDC (mainnet) when decimals are wrong (18 -> 6)', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          },
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe('18')
    expect(pool.tokenOut.decimals).toBe('6')
  })

  it('fixes USDC when decimals are 0 to expected 6', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          },
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '0',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenOut.decimals).toBe('6')
  })

  it('fixes unknown token with decimals 0 to DEFAULT_ERC20_DECIMALS', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: RANDOM_TOKEN,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'UNK',
            decimals: '0',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe(String(DEFAULT_ERC20_DECIMALS))
    expect(pool.tokenOut.decimals).toBe('18')
  })

  it('leaves unknown token with valid decimals unchanged', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: RANDOM_TOKEN,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'UNK',
            decimals: '18',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V3PoolInRoute
    expect(pool.tokenIn.decimals).toBe('18')
    expect(pool.tokenOut.decimals).toBe('18')
  })

  it('applies fix to V2 pool tokenIn, tokenOut, and reserve0/reserve1 tokens', () => {
    const route: V2PoolInRoute[][] = [
      [
        makeV2Pool(
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '18',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V2PoolInRoute
    expect(pool.tokenIn.decimals).toBe('6')
    expect(pool.tokenOut.decimals).toBe('18')
    expect(pool.reserve0.token.decimals).toBe('6')
    expect(pool.reserve1.token.decimals).toBe('18')
  })

  it('applies fix to V4 pool tokenIn and tokenOut', () => {
    const route: V4PoolInRoute[][] = [
      [
        makeV4Pool(
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '0',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    const pool = out[0][0] as V4PoolInRoute
    expect(pool.tokenIn.decimals).toBe('6')
    expect(pool.tokenOut.decimals).toBe('18')
  })

  it('does not mutate input route', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '18',
          },
          {
            address: WETH_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'WETH',
            decimals: '18',
          }
        ),
      ],
    ]
    const before = route[0][0] as V3PoolInRoute
    sanitizeRouteTokenDecimals(route)
    expect((route[0][0] as V3PoolInRoute).tokenIn.decimals).toBe('18')
    expect((route[0][0] as V3PoolInRoute).tokenOut.decimals).toBe('18')
    expect(route[0][0]).toStrictEqual(before)
  })

  it('sanitizes each hop in a multi-hop route', () => {
    const route: V3PoolInRoute[][] = [
      [
        makeV3Pool(
          {
            address: NATIVE_ADDRESS_FOR_TRADING_API,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'ETH',
            decimals: '18',
          },
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '18',
          }
        ),
      ],
      [
        makeV3Pool(
          {
            address: USDC_MAINNET,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'USDC',
            decimals: '0',
          },
          {
            address: RANDOM_TOKEN,
            chainId: CHAIN_ID_MAINNET,
            symbol: 'UNK',
            decimals: '0',
          }
        ),
      ],
    ]
    const out = sanitizeRouteTokenDecimals(route)
    expect(out).toHaveLength(2)

    const hop1 = out[0][0] as V3PoolInRoute
    expect(hop1.tokenIn.decimals).toBe('18')
    expect(hop1.tokenOut.decimals).toBe('6')

    const hop2 = out[1][0] as V3PoolInRoute
    expect(hop2.tokenIn.decimals).toBe('6')
    expect(hop2.tokenOut.decimals).toBe(String(DEFAULT_ERC20_DECIMALS))
  })

  it('returns empty route when given empty route', () => {
    const out = sanitizeRouteTokenDecimals([])
    expect(out).toHaveLength(0)
  })

  it('returns empty hop when given route with one empty hop', () => {
    const out = sanitizeRouteTokenDecimals([[]])
    expect(out).toHaveLength(1)
    expect(out[0]).toHaveLength(0)
  })
})
