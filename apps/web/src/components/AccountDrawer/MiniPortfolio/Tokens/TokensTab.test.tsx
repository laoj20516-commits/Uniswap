import { Token } from '@uniswap/sdk-core'
import { screen } from '@testing-library/react'
import Tokens from 'components/AccountDrawer/MiniPortfolio/Tokens/TokensTab'
import { PORTFOLIO_TOKEN_ROW_HEIGHT } from 'components/AccountDrawer/MiniPortfolio/PortfolioRow'
import { useTokenBalancesQuery } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import type { ReactNode } from 'react'
import {
  createMockApolloQueryLoading,
  createMockApolloQuerySuccess,
} from 'test-utils/apolloQueryTestDoubles'
import { mocked } from 'test-utils/mocked'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  PortfolioBalancesQuery,
  PortfolioBalancesQueryVariables,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { buildSortedPortfolioBalancesFromQueryData } from 'uniswap/src/features/dataApi/balances'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { portfolioBalance } from 'uniswap/src/test/fixtures'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

// Keep AdaptiveTokenBalancesProvider for appTestProviders' TokenBalancesProvider; stub only the hook TokensTab reads.
jest.mock('graphql/data/apollo/AdaptiveTokenBalancesProvider', () => ({
  ...jest.requireActual<typeof import('graphql/data/apollo/AdaptiveTokenBalancesProvider')>(
    'graphql/data/apollo/AdaptiveTokenBalancesProvider',
  ),
  useTokenBalancesQuery: jest.fn(),
}))

jest.mock('uniswap/src/features/dataApi/balances', () => ({
  ...jest.requireActual('uniswap/src/features/dataApi/balances'),
  buildSortedPortfolioBalancesFromQueryData: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  ...jest.requireActual('components/AccountDrawer/MiniPortfolio/hooks'),
  useAccountDrawer: () => ({
    open: jest.fn(),
    close: jest.fn(),
  }),
}))

jest.mock('hooks/useTokenContextMenu', () => ({
  useTokenContextMenu: () => [],
}))

jest.mock('components/AccountDrawer/MiniPortfolio/PortfolioLogo', () => ({
  PortfolioLogo: () => <div data-testid="portfolio-logo" />,
}))

jest.mock('nft/components/profile/view/EmptyWalletContent', () => ({
  EmptyWalletModule: ({ type }: { type: string }) => <div data-testid={`empty-wallet-${type}`} />,
}))

jest.mock('react-virtualized-auto-sizer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (size: { height: number; width: number }) => ReactNode
  }) => children({ height: PORTFOLIO_TOKEN_ROW_HEIGHT * 5, width: 360 }),
}))

const emptyPortfolioBalancesQuery: PortfolioBalancesQuery = {
  __typename: 'Query',
  portfolios: [],
}

function mockPortfolioQuerySuccess(data: PortfolioBalancesQuery = emptyPortfolioBalancesQuery) {
  return createMockApolloQuerySuccess<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>(data)
}

function mockPortfolioQueryLoading() {
  return createMockApolloQueryLoading<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>()
}

function mockBalance(index: number): PortfolioBalance {
  const address = `0x${index.toString(16).padStart(40, '0')}`
  const currency = new Token(UniverseChainId.Mainnet, address, 18, `T${index}`, `Token ${index}`)
  return portfolioBalance({
    id: `balance-${index}`,
    quantity: 1,
    balanceUSD: 1,
    relativeChange24: 0,
    isHidden: false,
    currencyInfo: {
      currency,
      currencyId: `${UniverseChainId.Mainnet}-${address}`,
      logoUrl: null,
      isSpam: false,
      safetyInfo: null,
    },
  })
}

describe('TokensTab virtualization', () => {
  beforeEach(() => {
    mocked(useTokenBalancesQuery).mockReset()
    mocked(buildSortedPortfolioBalancesFromQueryData).mockReset()
  })

  it('should not mount all portfolio rows for a large wallet balance list', async () => {
    const balances = Array.from({ length: 80 }, (_, index) => mockBalance(index))
    mocked(useTokenBalancesQuery).mockReturnValue(mockPortfolioQuerySuccess())
    mocked(buildSortedPortfolioBalancesFromQueryData).mockReturnValue({
      balances,
      hiddenBalances: [],
    })

    await renderAndFlush(<Tokens />)

    expect(useTokenBalancesQuery).toHaveBeenCalledWith({ cacheOnly: true })
    expect(screen.getByTestId(TestID.MiniPortfolioTokensList)).toBeInTheDocument()
    const mountedRows = screen.getAllByTestId(/^portfolio-token-row-/)
    expect(mountedRows.length).toBeGreaterThan(0)
    expect(mountedRows.length).toBeLessThan(40)
    expect(mountedRows.length).toBeLessThan(balances.length)
  })

  it('should show portfolio skeleton while first fetch has no rows yet', async () => {
    mocked(useTokenBalancesQuery).mockReturnValue(mockPortfolioQueryLoading())
    mocked(buildSortedPortfolioBalancesFromQueryData).mockReturnValue({
      balances: [],
      hiddenBalances: [],
    })

    await renderAndFlush(<Tokens />)
    expect(screen.getByTestId(TestID.PortfolioSkeleton)).toBeInTheDocument()
  })

  it('should show empty wallet module when there are no balances', async () => {
    mocked(useTokenBalancesQuery).mockReturnValue(mockPortfolioQuerySuccess())
    mocked(buildSortedPortfolioBalancesFromQueryData).mockReturnValue({
      balances: [],
      hiddenBalances: [],
    })

    await renderAndFlush(<Tokens />)
    expect(screen.getByTestId('empty-wallet-token')).toBeInTheDocument()
  })
})
