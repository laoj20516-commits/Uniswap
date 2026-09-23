import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../../types/chain.js'
import {
  exploreUrlParamToGraphqlChain,
  isValidExploreChainUrlParam,
} from './exploreUrlParamToGraphqlChain.js'

describe('exploreUrlParamToGraphqlChain', () => {
  it('should map explore urlParams to GraphQL Chain enum (not urlParam.toUpperCase())', () => {
    expect(exploreUrlParamToGraphqlChain('ethereum')).toBe(Chain.Ethereum)
    expect(exploreUrlParamToGraphqlChain('monad')).toBe(Chain.Monad)
    expect(exploreUrlParamToGraphqlChain('unichain_sepolia')).toBe(Chain.AstrochainSepolia)
    expect(exploreUrlParamToGraphqlChain('UNICHAIN_SEPOLIA')).toBeNull()
  })

  it('should validate urlParams without treating typos as valid chains', () => {
    expect(isValidExploreChainUrlParam('ethereun')).toBe(false)
    expect(isValidExploreChainUrlParam('potato')).toBe(false)
    expect(isValidExploreChainUrlParam('unichain_sepolia')).toBe(true)
  })
})
