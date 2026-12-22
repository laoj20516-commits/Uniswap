import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  USDC_ARBITRUM,
  USDC_OPTIMISM,
  USDC_POLYGON,
} from 'uniswap/src/constants/tokens'
import { resolvePermit2AutoStartTokenAddress } from 'utils/permit2AutoStartToken'
import { getAddress } from 'viem'

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const USDC_AVALANCHE = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E'

describe('resolvePermit2AutoStartTokenAddress', () => {
  it('should prefer best-token address on the wallet chain', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.Avalanche,
        bestTokenAddressOnChain: USDC_AVALANCHE,
      }),
    ).toBe(USDC_AVALANCHE)
  })

  it('should use Avalanche USDC when wallet chain is Avalanche and best token is missing', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.Avalanche,
      }),
    ).toBe(USDC_AVALANCHE)
  })

  it('should use mainnet USDC only when wallet chain is mainnet', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.Mainnet,
      }),
    ).toBe(USDC_MAINNET)
  })

  it('should use canonical native USDC on Optimism (not USDC.e)', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.Optimism,
      }),
    ).toBe(getAddress(USDC_OPTIMISM.address))
  })

  it('should use canonical native USDC on Polygon (not USDC.e)', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.Polygon,
      }),
    ).toBe(getAddress(USDC_POLYGON.address))
  })

  it('should use canonical native USDC on Arbitrum (not USDC.e)', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: UniverseChainId.ArbitrumOne,
      }),
    ).toBe(getAddress(USDC_ARBITRUM.address))
  })

  it('should not invent mainnet USDC for an unsupported chain id', () => {
    expect(
      resolvePermit2AutoStartTokenAddress({
        chainId: 999999,
      }),
    ).toBeUndefined()
  })

  it('should return undefined when chainId is missing', () => {
    expect(resolvePermit2AutoStartTokenAddress({ chainId: undefined })).toBeUndefined()
  })
})
