import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { isChainApplicableForV3SubgraphStaleness } from './validation.js'

describe('isChainApplicableForV3SubgraphStaleness', () => {
  it('should be false for Solana and UNKNOWN_CHAIN', () => {
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Solana)).toBe(false)
    expect(isChainApplicableForV3SubgraphStaleness(Chain.UnknownChain)).toBe(false)
  })

  it('should be true for EVM chains with V3 subgraph', () => {
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Ethereum)).toBe(true)
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Base)).toBe(true)
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Polygon)).toBe(true)
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Arbitrum)).toBe(true)
    expect(isChainApplicableForV3SubgraphStaleness(Chain.Optimism)).toBe(true)
  })
})
