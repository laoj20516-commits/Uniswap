import { Position, PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { useOpenLiquidityPositions } from 'components/Liquidity/hooks/useOpenLiquidityPositions'
import { parseRestPosition } from 'components/Liquidity/utils'
import { useFilterPossiblyMaliciousPositions } from 'hooks/useFilterPossiblyMaliciousPositions'
import getPositionFixture from 'playwright/mocks/rest/positions/get_position.json'
import {
  createMockGetPositionsQueryResult,
  createMockListPositionsResponse,
} from 'test-utils/getPositionsQueryTestDoubles'
import { mocked } from 'test-utils/mocked'
import { owner } from 'test-utils/pools/fixtures'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { useGetPositionsQuery } from 'uniswap/src/data/rest/getPositions'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('uniswap/src/data/rest/getPositions', () => ({
  useGetPositionsQuery: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  ...jest.requireActual('uniswap/src/features/chains/hooks/useEnabledChains'),
  useEnabledChains: jest.fn(),
}))

jest.mock('hooks/useFilterPossiblyMaliciousPositions', () => ({
  useFilterPossiblyMaliciousPositions: jest.fn(),
}))

const openRestPosition = Position.fromJson(getPositionFixture.position)
const parsedOpenPosition = parseRestPosition(openRestPosition)

const ENABLED_CHAINS = [UniverseChainId.Mainnet, UniverseChainId.Optimism]

describe('useOpenLiquidityPositions', () => {
  beforeEach(() => {
    mocked(useEnabledChains).mockReturnValue({
      chains: ENABLED_CHAINS,
      defaultChainId: UniverseChainId.Mainnet,
      isTestnetModeEnabled: false,
      gqlChains: [],
    })
    mocked(useGetPositionsQuery).mockReturnValue(
      createMockGetPositionsQueryResult({
        data: createMockListPositionsResponse([openRestPosition]),
        isLoading: false,
        isError: false,
      }),
    )
    mocked(useFilterPossiblyMaliciousPositions).mockImplementation((positions) => positions)
  })

  it('skips the REST query when account is undefined', async () => {
    await renderHookAndFlush(() => useOpenLiquidityPositions(undefined))

    expect(useGetPositionsQuery).toHaveBeenCalledWith(undefined, true)
  })

  it('requests open V2/V3/V4 positions across enabled chains when account is set', async () => {
    await renderHookAndFlush(() => useOpenLiquidityPositions(owner))

    expect(useGetPositionsQuery).toHaveBeenCalledWith(
      {
        address: owner,
        chainIds: ENABLED_CHAINS,
        positionStatuses: [PositionStatus.IN_RANGE, PositionStatus.OUT_OF_RANGE],
        protocolVersions: [ProtocolVersion.V2, ProtocolVersion.V3, ProtocolVersion.V4],
        includeHidden: true,
      },
      false,
    )
  })

  it('parses REST positions and runs the malicious-position filter on the result', async () => {
    const { result } = await renderHookAndFlush(() => useOpenLiquidityPositions(owner))

    expect(useFilterPossiblyMaliciousPositions).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ poolId: parsedOpenPosition?.poolId })]),
    )
    expect(result.current.positions).toEqual(
      expect.arrayContaining([expect.objectContaining({ poolId: parsedOpenPosition?.poolId })]),
    )
  })

  it('returns filtered positions from useFilterPossiblyMaliciousPositions', async () => {
    mocked(useFilterPossiblyMaliciousPositions).mockReturnValue([])

    const { result } = await renderHookAndFlush(() => useOpenLiquidityPositions(owner))

    expect(result.current.positions).toEqual([])
  })

  it('surfaces loading and error state from the REST query', async () => {
    mocked(useGetPositionsQuery).mockReturnValue(
      createMockGetPositionsQueryResult({
        data: undefined,
        isLoading: true,
        isError: false,
      }),
    )

    const { result: loading } = await renderHookAndFlush(() => useOpenLiquidityPositions(owner))
    expect(loading.current.isLoading).toBe(true)
    expect(loading.current.isError).toBe(false)

    mocked(useGetPositionsQuery).mockReturnValue(
      createMockGetPositionsQueryResult({
        data: undefined,
        isLoading: false,
        isError: true,
      }),
    )

    const { result: errored } = await renderHookAndFlush(() => useOpenLiquidityPositions(owner))
    expect(errored.current.isError).toBe(true)
  })

  it('returns an empty positions array when REST data is missing', async () => {
    mocked(useGetPositionsQuery).mockReturnValue(
      createMockGetPositionsQueryResult({
        data: undefined,
        isLoading: false,
        isError: false,
      }),
    )

    const { result } = await renderHookAndFlush(() => useOpenLiquidityPositions(owner))

    expect(useFilterPossiblyMaliciousPositions).toHaveBeenCalledWith([])
    expect(result.current.positions).toEqual([])
  })
})
