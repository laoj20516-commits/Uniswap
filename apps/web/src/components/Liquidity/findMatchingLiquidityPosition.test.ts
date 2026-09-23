import { FeeAmount } from '@laotl5342/v3-sdk'
import { findMatchingLiquidityPosition } from 'components/Liquidity/findMatchingLiquidityPosition'
import type { V3PositionInfo } from 'components/Liquidity/types'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { WETH9 } from '@uniswap/sdk-core'
import { toCurrencyAmount } from 'test-utils/constants'
import { validBEPoolToken0, validBEPoolToken1 } from 'test-utils/pools/fixtures'
import { PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { ProtocolVersion as GqlProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

function createV3Position(overrides: Partial<V3PositionInfo> = {}): V3PositionInfo {
  return {
    chainId: UniverseChainId.Mainnet,
    currency0Amount: toCurrencyAmount(USDC_MAINNET, 1),
    currency1Amount: toCurrencyAmount(WETH9[UniverseChainId.Mainnet], 1),
    status: PositionStatus.IN_RANGE,
    version: ProtocolVersion.V3,
    poolId: '0x1',
    tokenId: '42',
    feeTier: FeeAmount.LOW,
    v4hook: undefined,
    owner: '0x0',
    ...overrides,
  }
}

describe('findMatchingLiquidityPosition', () => {
  it('matches v3 position by tokens and fee', () => {
    const position = createV3Position({ feeTier: FeeAmount.LOW })
    const match = findMatchingLiquidityPosition([position], {
      chainId: UniverseChainId.Mainnet,
      token0: validBEPoolToken0,
      token1: validBEPoolToken1,
      feeTier: 500,
      protocolVersion: GqlProtocolVersion.V3,
    })
    expect(match?.tokenId).toBe('42')
  })

  it('returns undefined when fee does not match', () => {
    const position = createV3Position({ feeTier: FeeAmount.MEDIUM })
    expect(
      findMatchingLiquidityPosition([position], {
        chainId: UniverseChainId.Mainnet,
        token0: validBEPoolToken0,
        token1: validBEPoolToken1,
        feeTier: 500,
        protocolVersion: GqlProtocolVersion.V3,
      }),
    ).toBeUndefined()
  })
})
