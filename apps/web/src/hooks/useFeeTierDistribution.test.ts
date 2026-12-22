import { FeeAmount } from '@laotl5342/v3-sdk'
import { FEE_SELECTOR_FEE_TIERS } from 'components/FeeSelector/shared'
import { buildPoolsByFeeTier, useFeeTierDistribution } from 'hooks/useFeeTierDistribution'
import { PoolState, usePools } from 'hooks/usePools'
import { renderHook } from 'test-utils/renderHookUnit'
import {
  createMockFeeTierDistributionQuerySuccess,
  createMockIsV3SubgraphStaleQuerySuccess,
} from 'test-utils/feeTierDistributionQueryTestDoubles'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DAI, WETH } from 'uniswap/src/test/fixtures'
import {
  useFeeTierDistributionQuery,
  useIsV3SubgraphStaleQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => {
  const { UniverseChainId } = jest.requireActual<
    typeof import('uniswap/src/features/chains/types')
  >('uniswap/src/features/chains/types')
  return {
    useEnabledChains: () => ({ defaultChainId: UniverseChainId.Mainnet }),
  }
})

jest.mock('hooks/usePools', () => ({
  ...jest.requireActual<typeof import('hooks/usePools')>('hooks/usePools'),
  usePools: jest.fn(),
}))

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => ({
  ...jest.requireActual<typeof import('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks')>(
    'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks',
  ),
  useFeeTierDistributionQuery: jest.fn(),
  useIsV3SubgraphStaleQuery: jest.fn(),
}))

const usePoolsMock = jest.mocked(usePools)
const useFeeTierDistributionQueryMock = jest.mocked(useFeeTierDistributionQuery)
const useIsV3SubgraphStaleQueryMock = jest.mocked(useIsV3SubgraphStaleQuery)

function mockPoolStates(states: Partial<Record<FeeAmount, PoolState>> = {}): [PoolState, null][] {
  return FEE_SELECTOR_FEE_TIERS.map((fee) => {
    const state = states[fee] ?? PoolState.NOT_EXISTS
    return [state, null] as [PoolState, null]
  })
}

function mockSubgraphDistribution(
  distributionFractions: Partial<Record<FeeAmount, number>>,
  loading = false,
): void {
  useFeeTierDistributionQueryMock.mockReturnValue(
    createMockFeeTierDistributionQuerySuccess(
      Object.entries(distributionFractions).map(([feeTier, token0Supply]) => ({
        __typename: 'V3Pool',
        feeTier: Number(feeTier),
        token0Supply,
        token1Supply: 0,
      })),
      { loading },
    ),
  )
  useIsV3SubgraphStaleQueryMock.mockReturnValue(createMockIsV3SubgraphStaleQuerySuccess(false))
}

describe('buildPoolsByFeeTier', () => {
  it('should map pool states by fee tier index', () => {
    const pools = FEE_SELECTOR_FEE_TIERS.map((fee) =>
      fee === FeeAmount.MEDIUM
        ? ([PoolState.EXISTS, null] as [PoolState, null])
        : ([PoolState.NOT_EXISTS, null] as [PoolState, null]),
    )

    expect(buildPoolsByFeeTier(pools)[FeeAmount.MEDIUM]).toBe(PoolState.EXISTS)
    expect(buildPoolsByFeeTier(pools)[FeeAmount.LOW]).toBe(PoolState.NOT_EXISTS)
  })
})

describe('useFeeTierDistribution', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    usePoolsMock.mockReturnValue(mockPoolStates({ [FeeAmount.MEDIUM]: PoolState.EXISTS }))
    mockSubgraphDistribution({
      [FeeAmount.MEDIUM]: 0.8,
      [FeeAmount.LOW]: 0.2,
    })
  })

  it('should batch-fetch all fee tiers with a single usePools call', () => {
    renderHook(() => useFeeTierDistribution(WETH, DAI, UniverseChainId.Mainnet), {
      strictMode: false,
    })

    expect(usePoolsMock).toHaveBeenCalledTimes(1)
    expect(usePoolsMock).toHaveBeenLastCalledWith(
      FEE_SELECTOR_FEE_TIERS.map((fee) => [WETH, DAI, fee]),
      UniverseChainId.Mainnet,
    )
  })

  it('should expose poolsByFeeTier from the batched pool read', () => {
    usePoolsMock.mockReturnValue(
      mockPoolStates({
        [FeeAmount.MEDIUM]: PoolState.EXISTS,
        [FeeAmount.LOW]: PoolState.NOT_EXISTS,
      }),
    )

    const { result } = renderHook(() =>
      useFeeTierDistribution(WETH, DAI, UniverseChainId.Mainnet),
    )

    expect(result.current.poolsByFeeTier[FeeAmount.MEDIUM]).toBe(PoolState.EXISTS)
    expect(result.current.poolsByFeeTier[FeeAmount.LOW]).toBe(PoolState.NOT_EXISTS)
  })

  it('should expose pool objects by fee tier from the batched pool read', () => {
    usePoolsMock.mockReturnValue(mockPoolStates({ [FeeAmount.MEDIUM]: PoolState.EXISTS }))

    const { result } = renderHook(() =>
      useFeeTierDistribution(WETH, DAI, UniverseChainId.Mainnet),
    )

    expect(result.current.poolByFeeTier[FeeAmount.MEDIUM]).toBeNull()
    expect(result.current.poolByFeeTier[FeeAmount.LOW]).toBeNull()
  })

  it('should only include distribution percentages for on-chain existing pools', () => {
    const { result } = renderHook(() =>
      useFeeTierDistribution(WETH, DAI, UniverseChainId.Mainnet),
    )

    expect(result.current.distributions?.[FeeAmount.MEDIUM]).toBeCloseTo(80)
    expect(result.current.distributions?.[FeeAmount.LOW]).toBeUndefined()
    expect(result.current.largestUsageFeeTier).toBe(FeeAmount.MEDIUM)
  })

  it('should omit distribution percentages while pool reads are loading', () => {
    usePoolsMock.mockReturnValue(mockPoolStates({ [FeeAmount.MEDIUM]: PoolState.LOADING }))

    const { result } = renderHook(() =>
      useFeeTierDistribution(WETH, DAI, UniverseChainId.Mainnet),
    )

    expect(result.current.distributions).toBeUndefined()
    expect(result.current.poolsByFeeTier[FeeAmount.MEDIUM]).toBe(PoolState.LOADING)
  })
})
