import { Position, PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { parseRestPosition } from 'components/Liquidity/utils'
import { useAccount } from 'hooks/useAccount'
import Pool from 'pages/Pool/index'
import { useRequestPositionsForSavedPairs } from 'state/user/hooks'
import getPositionFixture from 'playwright/mocks/rest/positions/get_position.json'
import { mocked } from 'test-utils/mocked'
import { owner } from 'test-utils/pools/fixtures'
import { screen } from 'test-utils/render'
import { createMockExploreStatsQuerySuccess } from 'test-utils/exploreStatsQueryTestDoubles'
import {
  createMockGetPositionsInfiniteQueryLoading,
  createMockGetPositionsInfiniteQuerySuccess,
} from 'test-utils/getPositionsInfiniteQueryTestDoubles'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import { useGetPositionsInfiniteQuery } from 'uniswap/src/data/rest/getPositions'
import { useExploreStatsQuery } from 'uniswap/src/data/rest/exploreStats'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { usePositionVisibilityCheck } from 'uniswap/src/features/visibility/hooks/usePositionVisibilityCheck'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('uniswap/src/data/rest/getPositions', () => ({
  ...jest.requireActual('uniswap/src/data/rest/getPositions'),
  useGetPositionsInfiniteQuery: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  ...jest.requireActual('uniswap/src/features/chains/hooks/useEnabledChains'),
  useEnabledChains: jest.fn(),
}))

jest.mock('uniswap/src/features/visibility/hooks/usePositionVisibilityCheck', () => ({
  usePositionVisibilityCheck: jest.fn(),
}))

jest.mock('state/user/hooks', () => ({
  ...jest.requireActual('state/user/hooks'),
  useRequestPositionsForSavedPairs: jest.fn(),
}))

jest.mock('state/transactions/hooks', () => ({
  ...jest.requireActual('state/transactions/hooks'),
  usePendingLPTransactionsChangeListener: jest.fn(),
}))

jest.mock('hooks/useLpIncentives', () => ({
  useLpIncentives: () => ({
    isPendingTransaction: false,
    isModalOpen: false,
    tokenRewards: [],
    openModal: jest.fn(),
    closeModal: jest.fn(),
    setTokenRewards: jest.fn(),
    onTransactionSuccess: jest.fn(),
    hasCollectedRewards: false,
  }),
}))

jest.mock('uniswap/src/features/gating/hooks', () => ({
  ...jest.requireActual('uniswap/src/features/gating/hooks'),
  useFeatureFlag: jest.fn(() => false),
}))

jest.mock('uniswap/src/data/rest/exploreStats', () => ({
  useExploreStatsQuery: jest.fn(),
}))

jest.mock('pages/Pool/Positions/TopPools', () => ({
  TopPools: () => <div data-testid="top-pools-sidebar" />,
}))

jest.mock('components/Liquidity/LiquidityPositionCard', () => ({
  LiquidityPositionCard: ({ liquidityPosition }: { liquidityPosition: { poolId: string } }) => (
    <div data-testid="liquidity-position-card">{liquidityPosition.poolId}</div>
  ),
  LiquidityPositionCardLoader: () => <div data-testid="liquidity-position-card-loader" />,
}))

const restPosition = Position.fromJson(getPositionFixture.position)
const parsedRestPosition = parseRestPosition(restPosition)

function createRestPositionWithToken1(token1Address: string, tokenId: string): Position {
  const fixture = JSON.parse(JSON.stringify(getPositionFixture.position))
  fixture.v4Position.poolPosition.token1.address = token1Address
  fixture.v4Position.poolPosition.tokenId = tokenId
  return Position.fromJson(fixture)
}

const ENABLED_CHAINS = [UniverseChainId.Mainnet, UniverseChainId.Optimism]

type PositionVisibilityCheck = ReturnType<typeof usePositionVisibilityCheck>

describe('Pool positions page (integration)', () => {
  const visibilityCheck: jest.MockedFunction<PositionVisibilityCheck> = jest.fn(
    ({ isFlaggedSpam }) => !isFlaggedSpam,
  )

  beforeEach(() => {
    mocked(useRequestPositionsForSavedPairs).mockReturnValue([])
    mocked(useEnabledChains).mockReturnValue({
      chains: ENABLED_CHAINS,
      defaultChainId: UniverseChainId.Mainnet,
      isTestnetModeEnabled: false,
      gqlChains: [],
    })
    mocked(useExploreStatsQuery).mockReturnValue(createMockExploreStatsQuerySuccess())
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(createMockGetPositionsInfiniteQuerySuccess([]))
    mocked(usePositionVisibilityCheck).mockReturnValue(visibilityCheck)
    visibilityCheck.mockImplementation(({ isFlaggedSpam }: { isFlaggedSpam?: boolean }) => !isFlaggedSpam)
  })

  it('shows the disconnected welcome state when the wallet is not connected', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountDisconnected(),
    )

    await renderAndFlush(<Pool />)

    expect(screen.getByText(/welcome/i)).toBeInTheDocument()
    expect(screen.queryByTestId('liquidity-position-card')).not.toBeInTheDocument()
    expect(useGetPositionsInfiniteQuery).toHaveBeenCalledWith(expect.any(Object), true)
  })

  it('shows loading skeletons while positions are loading for a connected wallet', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(createMockGetPositionsInfiniteQueryLoading())

    await renderAndFlush(<Pool />)

    expect(screen.getAllByTestId('liquidity-position-card-loader').length).toBe(5)
    expect(screen.queryByTestId('liquidity-position-card')).not.toBeInTheDocument()
  })

  it('renders visible positions from REST data', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([restPosition]),
    )

    await renderAndFlush(<Pool />)

    expect(screen.getByTestId('liquidity-position-card')).toHaveTextContent(
      parsedRestPosition?.poolId ?? '',
    )
  })

  it('shows the connected empty state when REST returns no positions', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(createMockGetPositionsInfiniteQuerySuccess([]))

    await renderAndFlush(<Pool />)

    expect(screen.queryByTestId('liquidity-position-card')).not.toBeInTheDocument()
    expect(screen.getByText(/open a pool position/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument()
  })

  it('shows load more on the connected empty state when the page is empty but more pages exist', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([], { hasNextPage: true }),
    )

    await renderAndFlush(<Pool />)

    expect(screen.getByText(/open a pool position/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /load more/i })).toBeInTheDocument()
  })

  it('shows only the hidden expando when every position is user-hidden', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )

    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([restPosition]),
    )
    visibilityCheck.mockReturnValue(false)

    await renderAndFlush(<Pool />)

    expect(screen.queryByText(/open a pool position/i)).not.toBeInTheDocument()
    expect(screen.getByText(/^Hidden \(1\)$/i)).toBeInTheDocument()
    expect(screen.getAllByTestId('liquidity-position-card')).toHaveLength(1)
    expect(screen.getByTestId('liquidity-position-card')).toHaveTextContent(
      parsedRestPosition?.poolId ?? '',
    )
  })

  it('does not request closed positions in the default infinite query (closed uses Mini Portfolio)', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )

    await renderAndFlush(<Pool />)

    expect(useGetPositionsInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        positionStatuses: expect.not.arrayContaining([PositionStatus.CLOSED]),
      }),
      false,
    )
  })

  it('deduplicates positions with the same poolId, tokenId, and chainId', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([restPosition, restPosition]),
    )

    await renderAndFlush(<Pool />)

    expect(screen.getAllByTestId('liquidity-position-card')).toHaveLength(1)
  })

  it('requests infinite positions with enabled chains and open statuses when connected', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )

    await renderAndFlush(<Pool />)

    expect(useGetPositionsInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        address: owner,
        chainIds: ENABLED_CHAINS,
        positionStatuses: expect.arrayContaining([
          PositionStatus.IN_RANGE,
          PositionStatus.OUT_OF_RANGE,
        ]),
        includeHidden: true,
        pageSize: 25,
      }),
      false,
    )
  })

  it('shows load more when the infinite query has another page', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([restPosition], { hasNextPage: true }),
    )

    await renderAndFlush(<Pool />)

    expect(screen.getByRole('button', { name: /load more/i })).toBeInTheDocument()
  })

  it('renders hidden positions inside the expando when visibility check marks them hidden', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: owner,
        chainId: UniverseChainId.Mainnet,
      }),
    )

    const visibleRest = createRestPositionWithToken1(
      '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      '1',
    )
    const hiddenRest = createRestPositionWithToken1(
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      '2',
    )
    const visibleParsed = parseRestPosition(visibleRest)
    const hiddenParsed = parseRestPosition(hiddenRest)

    mocked(useGetPositionsInfiniteQuery).mockReturnValue(
      createMockGetPositionsInfiniteQuerySuccess([visibleRest, hiddenRest]),
    )
    visibilityCheck.mockImplementation(
      ({ poolId }) => poolId === visibleParsed?.poolId,
    )

    await renderAndFlush(<Pool />)

    const cards = screen.getAllByTestId('liquidity-position-card')
    expect(cards.map((card) => card.textContent)).toEqual(
      expect.arrayContaining([visibleParsed?.poolId, hiddenParsed?.poolId]),
    )
    expect(screen.getByText(/^Hidden \(1\)$/i)).toBeInTheDocument()
  })
})
