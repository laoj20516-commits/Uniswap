import { describe, expect, it } from '@jest/globals'

import { Chain } from '../../types/chain.js'
import { TokenStandard } from '../../types/graphql.js'
import {
  buildNestedPoolTokenParent,
  localTokenToGraphQLParent,
  toGraphQLTokenParentAddress,
} from './graphqlTokenParent.js'

describe('toGraphQLTokenParentAddress', () => {
  it('should map null and empty placeholders to undefined (upstream Maybe)', () => {
    expect(toGraphQLTokenParentAddress(null)).toBeUndefined()
    expect(toGraphQLTokenParentAddress(undefined)).toBeUndefined()
    expect(toGraphQLTokenParentAddress('')).toBeUndefined()
    expect(toGraphQLTokenParentAddress('null')).toBeUndefined()
  })

  it('should preserve contract addresses', () => {
    expect(toGraphQLTokenParentAddress('0x4200000000000000000000000000000000000006')).toBe(
      '0x4200000000000000000000000000000000000006',
    )
  })
})

describe('buildNestedPoolTokenParent', () => {
  it('should derive address from chain:address id without putting the full id in address', () => {
    const parent = buildNestedPoolTokenParent({
      tokenId: 'base:0x4200000000000000000000000000000000000006',
      chain: Chain.Base,
      symbol: 'WETH',
      name: 'Wrapped Ether',
      decimals: 18,
    })
    expect(parent).toBeDefined()
    expect(parent?.chain).toBe(Chain.Base)
    expect(parent?.address).toBe('0x4200000000000000000000000000000000000006')
    expect(parent?.address).not.toContain(':')
    expect(parent?.symbol).toBe('WETH')
  })

  it('should finalize native placeholders to NATIVE schema address', () => {
    const parent = buildNestedPoolTokenParent({
      tokenId: `ETHEREUM:${TokenStandard.Native}`,
      chain: Chain.Ethereum,
      symbol: 'ETH',
      name: 'Ethereum',
      decimals: 18,
    })
    expect(parent?.address).toBe(TokenStandard.Native)
    expect(parent?.standard).toBe(TokenStandard.Native)
  })
})

describe('localTokenToGraphQLParent', () => {
  it('should map null address via Maybe and attach _localData', () => {
    const parent = localTokenToGraphQLParent(
      {
        id: 'BASE:0x4200000000000000000000000000000000000006',
        chain: Chain.Base,
        address: null,
        symbol: 'WETH',
        name: 'Wrapped Ether',
        decimals: 18,
      },
      Chain.Base,
    )
    expect(parent?.address).toBe('0x4200000000000000000000000000000000000006')
    expect(parent?._localData?.symbol).toBe('WETH')
  })
})
