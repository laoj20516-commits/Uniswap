import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import { Currency, TokenStandard } from '../types/graphql.js'
import type { LocalPoolDataSource, LocalTokenDataSource } from '../types/dataSource.types.js'
import { enrichTokenMarketFromPoolsAggregation } from './enrichTokenMarketFromPools.js'

describe('enrichTokenMarketFromPoolsAggregation', () => {
  it('should split pool volume and TVL 50/50 between token0 and token1', () => {
    const addrA = '0x1111111111111111111111111111111111111111'
    const addrB = '0x2222222222222222222222222222222222222222'
    const pool: LocalPoolDataSource = {
      context: {},
      id: '0xpoolpoolpoolpoolpoolpoolpoolpoolpoolpoolpool',
      chain: Chain.Ethereum,
      chainId: 1,
      protocolVersion: 'V3',
      address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      token0: {
        id: `1:${addrA}`,
        address: addrA,
        chain: Chain.Ethereum,
        decimals: 18,
        name: 'A',
        symbol: 'A',
        standard: TokenStandard.Erc20,
      },
      token1: {
        id: `1:${addrB}`,
        address: addrB,
        chain: Chain.Ethereum,
        decimals: 18,
        name: 'B',
        symbol: 'B',
        standard: TokenStandard.Erc20,
      },
      token0Supply: '1',
      token1Supply: '1',
      volumeUSD: { id: 'vol', value: 240, currency: Currency.Usd, __typename: 'Amount' },
      totalLiquidity: { id: 'tvl', value: 2000, currency: Currency.Usd, __typename: 'Amount' },
    }

    const tokenA: LocalTokenDataSource = {
      id: `1:${addrA}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addrA,
      decimals: 18,
      name: 'A',
      symbol: 'A',
    }
    const tokenB: LocalTokenDataSource = {
      id: `1:${addrB}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addrB,
      decimals: 18,
      name: 'B',
      symbol: 'B',
    }

    const tokens = [tokenA, tokenB]
    const updated = enrichTokenMarketFromPoolsAggregation(tokens, [pool])
    expect(updated).toBe(2)
    expect(tokenA.market?.volume24H?.value).toBe(120)
    expect(tokenA.market?.volumeUSD?.value).toBe(120)
    expect(tokenA.market?.totalValueLocked?.value).toBe(1000)
    expect(tokenA.market?.volume1Hour?.value).toBeCloseTo(5)
    expect(tokenA.market?.volume1Week?.value).toBeCloseTo(840)
    expect(tokenB.market?.volume24H?.value).toBe(120)
    expect(tokenB.market?.totalValueLocked?.value).toBe(1000)
  })

  it('should not overwrite existing positive market volume', () => {
    const addrA = '0x3333333333333333333333333333333333333333'
    const addrB = '0x4444444444444444444444444444444444444444'
    const pool: LocalPoolDataSource = {
      context: {},
      id: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      chain: Chain.Ethereum,
      chainId: 1,
      protocolVersion: 'V3',
      address: '0xcccccccccccccccccccccccccccccccccccccccc',
      token0: {
        id: `1:${addrA}`,
        address: addrA,
        chain: Chain.Ethereum,
        decimals: 18,
        name: 'A',
        symbol: 'A',
        standard: TokenStandard.Erc20,
      },
      token1: {
        id: `1:${addrB}`,
        address: addrB,
        chain: Chain.Ethereum,
        decimals: 18,
        name: 'B',
        symbol: 'B',
        standard: TokenStandard.Erc20,
      },
      token0Supply: '1',
      token1Supply: '1',
      volumeUSD: { id: 'v', value: 100, currency: Currency.Usd, __typename: 'Amount' },
    }

    const tokenA: LocalTokenDataSource = {
      id: `1:${addrA}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addrA,
      decimals: 18,
      name: 'A',
      symbol: 'A',
      market: {
        volume24H: { id: 'x', value: 999, currency: Currency.Usd, __typename: 'Amount' },
      },
    }

    enrichTokenMarketFromPoolsAggregation([tokenA], [pool])
    expect(tokenA.market?.volume24H?.value).toBe(999)
  })
})
