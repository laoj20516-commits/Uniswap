/**
 * GraphQL Token.chain emission: Chain enum only (never chainId 1 / "1").
 */
import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import type { LocalTokenDataSource, TokenReference } from '../../types/dataSource.types.js'
import {
  Currency,
  GraphQLTypename,
  PoolTransactionType,
  ProtocolVersion,
} from '../../types/graphql.js'
import { cleanTokenData, validateTransactionCache } from './cleanup.js'

const USDC_ADDRESS = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const WETH_ADDRESS = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

describe('cleanTokenData GraphQL Chain enum contract', () => {
  it('should emit ETHEREUM when local token.chain stores chainId 1', () => {
    const local: LocalTokenDataSource = {
      id: `1:${USDC_ADDRESS}`,
      address: USDC_ADDRESS,
      chain: 1,
      chainId: 1,
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
    }

    const ref: TokenReference = {
      id: `1:${USDC_ADDRESS}`,
      address: USDC_ADDRESS,
      chain: Chain.Ethereum,
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      __typename: GraphQLTypename.Token,
    }

    const cleaned = cleanTokenData(local, Chain.Ethereum, ref)
    expect(cleaned?.chain).toBe(Chain.Ethereum)
    expect(cleaned?.id).toBe(`${Chain.Ethereum}:${USDC_ADDRESS.toLowerCase()}`)
  })

  it('should emit ETHEREUM when local token.chain stores string "1"', () => {
    const local: LocalTokenDataSource = {
      id: `1:${USDC_ADDRESS}`,
      address: USDC_ADDRESS,
      chain: '1',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
    }

    const ref: TokenReference = {
      id: `1:${USDC_ADDRESS}`,
      address: USDC_ADDRESS,
      chain: Chain.Ethereum,
      __typename: GraphQLTypename.Token,
    }

    const cleaned = cleanTokenData(local, Chain.Ethereum, ref)
    expect(cleaned?.chain).toBe(Chain.Ethereum)
  })
})

describe('validateTransactionCache GraphQL Chain enum contract', () => {
  const baseTx = {
    id: 'tx-1',
    chain: Chain.Ethereum,
    protocolVersion: ProtocolVersion.V3,
    timestamp: 1,
    hash: '0xabc',
    account: '0xdef',
    token0Quantity: '1',
    token1Quantity: '1',
    type: PoolTransactionType.Swap,
    usdValue: { value: 1, currency: Currency.Usd },
  }

  it('should reject token0.chain when it is chainId string "1"', () => {
    const candidate = {
      ...baseTx,
      token0: {
        id: 't0',
        address: USDC_ADDRESS,
        symbol: 'USDC',
        chain: '1',
        decimals: 6,
      },
      token1: {
        id: 't1',
        address: WETH_ADDRESS,
        symbol: 'WETH',
        chain: Chain.Ethereum,
        decimals: 18,
      },
    }
    expect(typeof candidate.token0.chain).toBe('string')
    expect(candidate.token0.chain).toBe('1')
    expect(validateTransactionCache(candidate)).toBe(false)
  })

  it('should accept token chains that are GraphQL Chain enums', () => {
    expect(
      validateTransactionCache({
        ...baseTx,
        token0: {
          id: 't0',
          address: USDC_ADDRESS,
          symbol: 'USDC',
          chain: Chain.Ethereum,
          decimals: 6,
        },
        token1: {
          id: 't1',
          address: WETH_ADDRESS,
          symbol: 'WETH',
          chain: Chain.Ethereum,
          decimals: 18,
        },
      }),
    ).toBe(true)
  })
})
