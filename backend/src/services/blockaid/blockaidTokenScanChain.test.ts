import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { resolveBlockaidTokenScanChainSlug } from './blockaidTokenScanChain.js'

describe('resolveBlockaidTokenScanChainSlug', () => {
  it('should use blockaidChain override when valid', () => {
    expect(
      resolveBlockaidTokenScanChainSlug({
        blockaidChain: 'Ethereum',
        chain: Chain.UnknownChain,
      }),
    ).toBe('ethereum')
  })

  it('should map GraphQL chain enum string', () => {
    expect(resolveBlockaidTokenScanChainSlug({ chain: Chain.Ethereum })).toBe('ethereum')
    expect(resolveBlockaidTokenScanChainSlug({ chain: Chain.Bnb })).toBe('bsc')
    expect(resolveBlockaidTokenScanChainSlug({ chain: Chain.Solana })).toBe('solana')
  })

  it('should map chainId when chain missing', () => {
    expect(resolveBlockaidTokenScanChainSlug({ chainId: 1 })).toBe('ethereum')
    expect(resolveBlockaidTokenScanChainSlug({ chainId: '137' })).toBe('polygon')
  })

  it('should return null for invalid override', () => {
    expect(resolveBlockaidTokenScanChainSlug({ blockaidChain: '../evil' })).toBeNull()
  })

  it('should return null when chain unknown', () => {
    expect(resolveBlockaidTokenScanChainSlug({ chain: 'NOT_A_CHAIN' })).toBeNull()
  })
})
