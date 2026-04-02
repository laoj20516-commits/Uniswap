/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const jest: {
  fn: () => any
  mock: (moduleName: string, factory: () => any) => void
  requireActual: <T = unknown>(moduleName: string) => T
}

jest.mock('./tokenDisplayResolver.js', () => {
  const actual = jest.requireActual<typeof import('./tokenDisplayResolver.js')>('./tokenDisplayResolver.js')
  return {
    ...actual,
    resolveTokenDisplayInfo: jest.fn(),
  }
})

import { resolveTokenDisplayInfo } from './tokenDisplayResolver.js'
import {
  buildQuotePoolInfo,
  buildQuoteV2PairOutput,
  normalizeQuoteFeeTier,
} from './quotePoolOutputBuilders.js'

describe('quotePoolOutputBuilders', () => {
  const mockResolveTokenDisplayInfo = resolveTokenDisplayInfo as any

  beforeEach(() => {
    mockResolveTokenDisplayInfo.mockReset()
    mockResolveTokenDisplayInfo
      .mockReturnValueOnce({ symbol: 'AAA', name: 'Token AAA' })
      .mockReturnValueOnce({ symbol: 'BBB', name: 'Token BBB' })
  })

  it('should normalize invalid quote fee tier to default', () => {
    expect(normalizeQuoteFeeTier('not-a-number')).toBe('3000')
  })

  it('should normalize missing and decimal quote fee tier values', () => {
    expect(normalizeQuoteFeeTier(null)).toBe('3000')
    expect(normalizeQuoteFeeTier('0.0005')).toBe('5')
  })

  it('should build PoolInfo with resolved token display info and normalized fee tier', () => {
    const pool = buildQuotePoolInfo({
      id: 'pool-1',
      chainId: 1,
      poolAddress: '0xpool',
      token0: { id: '0xt0', symbol: '', name: '', decimals: '6', priceUSD: 1.5 },
      token1: { id: '0xt1', symbol: '', name: '', decimals: '18', priceUSD: '2.5' },
      feeTier: 0.003,
      liquidity: '100',
      sqrtPrice: '200',
      tick: '300',
      token0Price: '1.1',
      token1Price: '0.9',
      totalValueLockedUSD: '400',
    }) as any

    expect(pool.token0).toEqual({
      id: '0xt0',
      symbol: 'AAA',
      name: 'Token AAA',
      decimals: 6,
      priceUSD: '1.5',
    })
    expect(pool.token1).toEqual({
      id: '0xt1',
      symbol: 'BBB',
      name: 'Token BBB',
      decimals: 18,
      priceUSD: '2.5',
    })
    expect(pool.feeTier).toBe('30')
    expect(pool.poolAddress).toBe('0xpool')
  })

  it('should build V2 pair output with resolved token display info', () => {
    mockResolveTokenDisplayInfo.mockReset()
    mockResolveTokenDisplayInfo
      .mockReturnValueOnce({ symbol: 'USDC', name: 'USD Coin' })
      .mockReturnValueOnce({ symbol: 'WETH', name: 'Wrapped Ether' })

    const pair = buildQuoteV2PairOutput({
      id: 'pair-1',
      chainId: 1,
      reserve0: '10',
      reserve1: '20',
      reserveUSD: '30',
      totalSupply: '40',
      token0: { id: '0xusdc', symbol: '', name: '', decimals: '6' },
      token1: { id: '0xweth', symbol: '', name: '', decimals: 18 },
    })

    expect(pair.token0).toEqual({
      id: '0xusdc',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: '6',
    })
    expect(pair.token1).toEqual({
      id: '0xweth',
      symbol: 'WETH',
      name: 'Wrapped Ether',
      decimals: '18',
    })
    expect(pair.reserveUSD).toBe('30')
    expect(pair.totalSupply).toBe('40')
  })

  it('should keep building pool output when resolver returns empty symbol but valid name', () => {
    mockResolveTokenDisplayInfo.mockReset()
    mockResolveTokenDisplayInfo
      .mockReturnValueOnce({ symbol: '', name: 'Native Ether' })
      .mockReturnValueOnce({ symbol: 'USDC', name: 'USD Coin' })

    const pool = buildQuotePoolInfo({
      id: 'pool-native',
      chainId: 1,
      token0: { id: 'native', symbol: '', name: '', decimals: 18, priceUSD: '1' },
      token1: { id: '0xusdc', symbol: '', name: '', decimals: 6, priceUSD: '1' },
      feeTier: null,
      liquidity: '1',
      sqrtPrice: '2',
      tick: '3',
      token0Price: '4',
      token1Price: '5',
      totalValueLockedUSD: '6',
    }) as any

    expect(pool.token0.symbol).toBe('UNKNOWN')
    expect(pool.token0.name).toBe('Native Ether')
    expect(pool.feeTier).toBe('3000')
  })

  it('should preserve distinct native ETH and wrapped WETH display outputs', () => {
    mockResolveTokenDisplayInfo.mockReset()
    mockResolveTokenDisplayInfo
      .mockReturnValueOnce({ symbol: 'ETH', name: 'Ether' })
      .mockReturnValueOnce({ symbol: 'WETH', name: 'Wrapped Ether' })

    const pool = buildQuotePoolInfo({
      id: 'pool-eth-weth',
      chainId: 1,
      token0: { id: 'native-eth', symbol: '', name: '', decimals: 18, priceUSD: '3000' },
      token1: { id: '0xweth', symbol: '', name: '', decimals: 18, priceUSD: '3000' },
      feeTier: 500,
      liquidity: '1000',
      sqrtPrice: '2000',
      tick: '10',
      token0Price: '1',
      token1Price: '1',
      totalValueLockedUSD: '999',
    }) as any

    expect(mockResolveTokenDisplayInfo.mock.calls).toEqual([
      ['native-eth', '', '', 1],
      ['0xweth', '', '', 1],
    ])
    expect(pool.token0.symbol).toBe('ETH')
    expect(pool.token0.name).toBe('Ether')
    expect(pool.token1.symbol).toBe('WETH')
    expect(pool.token1.name).toBe('Wrapped Ether')
  })

  it('should map mainnet WETH contract to native ETH on API pool output', () => {
    mockResolveTokenDisplayInfo.mockReset()
    mockResolveTokenDisplayInfo
      .mockReturnValueOnce({ symbol: 'WETH', name: 'Wrapped Ether' })
      .mockReturnValueOnce({ symbol: 'USDC', name: 'USD Coin' })

    const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    const pool = buildQuotePoolInfo({
      id: 'pool-weth-usdc',
      chainId: 1,
      poolAddress: '0xpool',
      token0: {
        id: WETH_MAINNET,
        symbol: '',
        name: '',
        decimals: '18',
        priceUSD: 3000,
      },
      token1: {
        id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: '6',
        priceUSD: 1,
      },
      feeTier: 500,
      liquidity: '1',
      sqrtPrice: '2',
      tick: '3',
      token0Price: '1',
      token1Price: '1',
      totalValueLockedUSD: '9',
    }) as any

    expect(pool.token0.id.toLowerCase()).toBe('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')
    expect(pool.token0.symbol).toBe('ETH')
    expect(pool.token0.name).toBe('Ethereum')
    expect(pool.token1.symbol).toBe('USDC')
  })
})
