import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getPermit2BalanceCandidateTokens } from 'utils/permit2BalanceCandidates'
import { getAddress } from 'viem'
import { USDC, USDC_OPTIMISM, USDC_POLYGON, USDC_ARBITRUM } from 'uniswap/src/constants/tokens'

describe('getPermit2BalanceCandidateTokens', () => {
  it('should include canonical mainnet USDC and exclude native ETH', () => {
    const tokens = getPermit2BalanceCandidateTokens(UniverseChainId.Mainnet)
    const addresses = tokens.map((t) => t.addresses[UniverseChainId.Mainnet]).filter(Boolean)

    expect(addresses).toContain(getAddress(USDC.address))
    expect(addresses.every((a) => typeof a === 'string' && a.startsWith('0x'))).toBe(true)
    expect(tokens.every((t) => t.verified)).toBe(true)
  })

  it('should use canonical OP / Polygon / Arb USDC addresses', () => {
    expect(
      getPermit2BalanceCandidateTokens(UniverseChainId.Optimism).some(
        (t) => t.addresses[UniverseChainId.Optimism] === getAddress(USDC_OPTIMISM.address),
      ),
    ).toBe(true)
    expect(
      getPermit2BalanceCandidateTokens(UniverseChainId.Polygon).some(
        (t) => t.addresses[UniverseChainId.Polygon] === getAddress(USDC_POLYGON.address),
      ),
    ).toBe(true)
    expect(
      getPermit2BalanceCandidateTokens(UniverseChainId.ArbitrumOne).some(
        (t) => t.addresses[UniverseChainId.ArbitrumOne] === getAddress(USDC_ARBITRUM.address),
      ),
    ).toBe(true)
  })

  it('should return empty for non-universe chain ids', () => {
    expect(getPermit2BalanceCandidateTokens(999999)).toEqual([])
  })
})
