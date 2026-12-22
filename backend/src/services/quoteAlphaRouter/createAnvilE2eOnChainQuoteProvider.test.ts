import { ChainId } from '@uniswap/sdk-core'
import { JsonRpcProvider } from '@ethersproject/providers'
import { describe, expect, it } from '@jest/globals'
import { createAnvilE2eOnChainQuoteProvider } from './createAnvilE2eOnChainQuoteProvider.js'

describe('createAnvilE2eOnChainQuoteProvider', () => {
  it('should construct throttled OnChainQuoteProvider for mainnet Anvil', () => {
    const provider = new JsonRpcProvider('http://127.0.0.1:8545', ChainId.MAINNET)
    const quoteProvider = createAnvilE2eOnChainQuoteProvider(ChainId.MAINNET, provider)
    expect(quoteProvider).toBeDefined()
    expect(typeof quoteProvider.getQuotesManyExactIn).toBe('function')
  })
})
