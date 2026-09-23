import { describe, expect, it } from '@jest/globals'
import { getAddress } from 'viem'
import { resolveUseBestTokenMainnetWarmupAddresses } from 'test-fixtures/anvil/forkWarmup'
import { getPermit2BalanceCandidateTokens } from 'utils/permit2BalanceCandidates'

describe('resolveUseBestTokenMainnetWarmupAddresses', () => {
  it('should match production useBestToken Permit2 candidate set on mainnet', () => {
    const warmed = resolveUseBestTokenMainnetWarmupAddresses()
    const production = getPermit2BalanceCandidateTokens(1)
      .map((t) => t.addresses[1])
      .filter((raw): raw is `0x${string}` => typeof raw === 'string' && raw.length > 0)
      .map((raw) => getAddress(raw))

    expect(warmed).toEqual(production)
    expect(warmed).toEqual(
      expect.arrayContaining([
        getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'), // USDC
        getAddress('0xdAC17F958D2ee523a2206206994597C13D831ec7'), // USDT
        getAddress('0x6B175474E89094C44Da98b954EedeAC495271d0F'), // DAI
        getAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'), // WETH
        getAddress('0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'), // WBTC
      ]),
    )
    expect(warmed).toHaveLength(5)
  })
})
