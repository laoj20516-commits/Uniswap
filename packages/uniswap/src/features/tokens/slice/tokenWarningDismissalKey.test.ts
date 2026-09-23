import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getTokenWarningDismissalKey } from 'uniswap/src/features/tokens/slice/tokenWarningDismissalKey'

describe('getTokenWarningDismissalKey', () => {
  it('returns Solana mint unchanged (base58, case-sensitive)', () => {
    const mint = 'NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump'
    expect(getTokenWarningDismissalKey(UniverseChainId.Solana, mint)).toBe(mint)
  })

  it('normalizes EVM addresses to lowercase hex', () => {
    expect(
      getTokenWarningDismissalKey(
        UniverseChainId.Mainnet,
        '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      ),
    ).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('returns null for empty address', () => {
    expect(getTokenWarningDismissalKey(UniverseChainId.Mainnet, '')).toBeNull()
    expect(getTokenWarningDismissalKey(UniverseChainId.Solana, '   ')).toBeNull()
  })
})
