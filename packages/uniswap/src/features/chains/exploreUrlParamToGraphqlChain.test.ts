import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { exploreUrlParamToGraphqlChain } from 'uniswap/src/features/chains/exploreUrlParamToGraphqlChain'
import { ALL_CHAIN_IDS } from 'uniswap/src/features/chains/types'

describe('exploreUrlParamToGraphqlChain', () => {
  it('should match every chain urlParam → backendChain.chain (via getChainInfo)', () => {
    for (const chainId of ALL_CHAIN_IDS) {
      const info = getChainInfo(chainId)
      expect(exploreUrlParamToGraphqlChain(info.urlParam)).toBe(info.backendChain.chain)
    }
  })

  it('should reject empty and case-mismatched slugs', () => {
    expect(exploreUrlParamToGraphqlChain('')).toBeNull()
    expect(exploreUrlParamToGraphqlChain('UNICHAIN_SEPOLIA')).toBeNull()
    expect(exploreUrlParamToGraphqlChain('ethereun')).toBeNull()
  })
})
