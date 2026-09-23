import { PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import Pools from 'components/AccountDrawer/MiniPortfolio/Pools/PoolsTab'
import {
  createMockGetPositionsQueryResult,
  createMockListPositionsResponse,
} from 'test-utils/getPositionsQueryTestDoubles'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { useGetPositionsQuery } from 'uniswap/src/data/rest/getPositions'

jest.mock('uniswap/src/data/rest/getPositions', () => ({
  useGetPositionsQuery: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  useAccountDrawer: () => ({
    open: jest.fn(),
    close: jest.fn(),
  }),
}))

jest.mock('nft/components/profile/view/EmptyWalletContent', () => ({
  EmptyWalletModule: ({ type }: { type: string }) => <div data-testid={`empty-wallet-${type}`} />,
}))

jest.mock('components/AccountDrawer/MiniPortfolio/PortfolioRow', () => ({
  PortfolioSkeleton: () => <div data-testid="portfolio-skeleton" />,
}))

jest.spyOn(console, 'warn').mockImplementation()

const mockedUseGetPositionsQuery = useGetPositionsQuery as jest.MockedFunction<typeof useGetPositionsQuery>

function mockPositionsQueries({
  open,
  closed,
  openLoading = false,
  closedLoading = false,
}: {
  open?: ReturnType<typeof createMockListPositionsResponse>
  closed?: ReturnType<typeof createMockListPositionsResponse>
  openLoading?: boolean
  closedLoading?: boolean
}): void {
  mockedUseGetPositionsQuery.mockImplementation((input) => {
    const isClosed = Boolean(input?.positionStatuses?.includes(PositionStatus.CLOSED))
    if (isClosed) {
      return createMockGetPositionsQueryResult({
        data: closed,
        isLoading: closedLoading,
      })
    }
    return createMockGetPositionsQueryResult({
      data: open,
      isLoading: openLoading,
    })
  })
}

describe('PoolsTab', () => {
  beforeEach(() => {
    mockedUseGetPositionsQuery.mockReset()
  })

  it('should show empty pools module when both open and closed ListPositions return no positions', async () => {
    mockPositionsQueries({
      open: createMockListPositionsResponse([]),
      closed: createMockListPositionsResponse([]),
    })

    const { findByTestId } = await renderAndFlush(<Pools account="0x0000000000000000000000000000000000000001" />)
    expect(await findByTestId('empty-wallet-pool')).toBeTruthy()
  })

  it('should keep skeleton while closed positions are still loading after open returns empty', async () => {
    mockPositionsQueries({
      open: createMockListPositionsResponse([]),
      closed: undefined,
      closedLoading: true,
    })

    const { findByTestId, queryByTestId } = await renderAndFlush(
      <Pools account="0x0000000000000000000000000000000000000001" />,
    )
    expect(await findByTestId('portfolio-skeleton')).toBeTruthy()
    expect(queryByTestId('empty-wallet-pool')).toBeNull()
  })
})
