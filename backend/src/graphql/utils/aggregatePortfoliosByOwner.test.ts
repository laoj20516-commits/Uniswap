import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import type { LocalPortfolioDataSource } from '../../types/dataSource.types.js'
import { Currency as CurrencyEnum, GraphQLTypename } from '../../types/graphql.js'
import { aggregatePortfoliosByOwner } from './aggregatePortfoliosByOwner.js'

describe('aggregatePortfoliosByOwner', () => {
  it('should merge per-chain shells into one portfolio per owner with fallbackChainIds', () => {
    const shells: LocalPortfolioDataSource[] = [
      {
        id: 'portfolio_0xabc_42161',
        ownerAddress: '0xAbC',
        chain: Chain.Arbitrum,
        chainId: 42161,
        tokenBalances: [],
        allowOnChainNativeBalanceFallback: true,
        __typename: GraphQLTypename.Portfolio,
      },
      {
        id: 'portfolio_0xabc_1',
        ownerAddress: '0xabc',
        chain: Chain.Ethereum,
        chainId: 1,
        tokenBalances: [],
        allowOnChainNativeBalanceFallback: true,
        __typename: GraphQLTypename.Portfolio,
      },
    ]

    const result = aggregatePortfoliosByOwner(shells, [Chain.Arbitrum, Chain.Ethereum])
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('portfolio_0xabc')
    expect(result[0].ownerAddress).toBe('0xabc')
    expect(result[0].chain).toBe(Chain.Ethereum)
    expect(result[0].chainId).toBe(1)
    expect(result[0].allowOnChainNativeBalanceFallback).toBe(true)
    expect(result[0].fallbackChainIds?.sort((a, b) => a - b)).toEqual([1, 42161])
    expect(result[0].tokenBalances).toEqual([])
  })

  it('should merge tokenBalances across chains and disable fallback when balances exist', () => {
    const rows: LocalPortfolioDataSource[] = [
      {
        id: 'p_arb',
        ownerAddress: '0x1',
        chain: Chain.Arbitrum,
        chainId: 42161,
        tokenBalances: [
          {
            id: 'tb_arb',
            token: { id: '42161:native', chain: Chain.Arbitrum, address: 'NATIVE' },
            quantity: '1',
            denominatedValue: { id: 'a', value: 5, currency: CurrencyEnum.Usd },
          },
        ],
        allowOnChainNativeBalanceFallback: true,
      },
      {
        id: 'p_eth',
        ownerAddress: '0x1',
        chain: Chain.Ethereum,
        chainId: 1,
        tokenBalances: [
          {
            id: 'tb_eth',
            token: { id: '1:native', chain: Chain.Ethereum, address: 'NATIVE' },
            quantity: '2',
            denominatedValue: { id: 'b', value: 10, currency: CurrencyEnum.Usd },
          },
        ],
      },
    ]

    const result = aggregatePortfoliosByOwner(rows)
    expect(result).toHaveLength(1)
    expect(result[0].tokenBalances).toHaveLength(2)
    expect(result[0].allowOnChainNativeBalanceFallback).toBe(false)
    expect(result[0].fallbackChainIds).toBeUndefined()
  })

  it('should keep separate portfolios for different owners', () => {
    const rows: LocalPortfolioDataSource[] = [
      {
        id: 'p_a',
        ownerAddress: '0xaa',
        chain: Chain.Ethereum,
        chainId: 1,
        tokenBalances: [],
        allowOnChainNativeBalanceFallback: true,
      },
      {
        id: 'p_b',
        ownerAddress: '0xbb',
        chain: Chain.Ethereum,
        chainId: 1,
        tokenBalances: [],
        allowOnChainNativeBalanceFallback: true,
      },
    ]
    const result = aggregatePortfoliosByOwner(rows)
    expect(result).toHaveLength(2)
    expect(result.map((p) => p.ownerAddress).sort()).toEqual(['0xaa', '0xbb'])
  })
})
