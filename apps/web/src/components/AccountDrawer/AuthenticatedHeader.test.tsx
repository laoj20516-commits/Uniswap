import AuthenticatedHeader from 'components/AccountDrawer/AuthenticatedHeader'
import {
  AUTHENTICATED_HEADER_TEST_ACCOUNT,
  createPortfolioBalancesApolloMock,
} from 'components/AccountDrawer/authenticatedHeaderTestFixtures'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { useAccount } from 'hooks/useAccount'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { mocked } from 'test-utils/mocked'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { shortenAddress } from 'utilities/src/addresses'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import type { Address } from 'viem'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

function AuthenticatedHeaderTestHarness({
  account,
  openSettings = jest.fn(),
  openDrawerOnMount = false,
}: {
  account: Address
  openSettings?: () => void
  openDrawerOnMount?: boolean
}) {
  const drawer = useAccountDrawer()
  const location = useLocation()
  const openedOnMountRef = useRef(false)

  useEffect(() => {
    if (openDrawerOnMount && !openedOnMountRef.current) {
      drawer.open()
      openedOnMountRef.current = true
    }
  }, [drawer, openDrawerOnMount])

  return (
    <>
      <div data-testid="drawer-is-open">{String(drawer.isOpen)}</div>
      <div data-testid="router-path">{location.pathname}</div>
      <AuthenticatedHeader account={account} openSettings={openSettings} />
    </>
  )
}

async function renderAuthenticatedHeader(
  options: {
    apolloMocks?: ReturnType<typeof createPortfolioBalancesApolloMock>[]
    memoryRouterInitialEntries?: string[]
    openDrawerOnMount?: boolean
    openSettings?: () => void
  } = {},
) {
  const {
    apolloMocks = [],
    memoryRouterInitialEntries = ['/'],
    openDrawerOnMount = false,
    openSettings = jest.fn(),
  } = options

  const result = await renderAndFlush(
    <Routes>
      <Route
        path="*"
        element={
          <AuthenticatedHeaderTestHarness
            account={AUTHENTICATED_HEADER_TEST_ACCOUNT}
            openSettings={openSettings}
            openDrawerOnMount={openDrawerOnMount}
          />
        }
      />
    </Routes>,
    {
      apolloMocks,
      memoryRouterInitialEntries,
    },
  )
  await flushProviderAsyncState()
  return result
}

describe('AuthenticatedHeader', () => {
  jest.setTimeout(60_000)

  beforeEach(() => {
    // TokenBalancesProvider fetches only when `useAccount().address` is set (production: drawer
    // mounts after connect). Without this, Adaptive never runs PortfolioBalances and empty/non-zero
    // paths cannot settle.
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: AUTHENTICATED_HEADER_TEST_ACCOUNT,
        chainId: UniverseChainId.Mainnet,
      }),
    )
  })

  it('should render shortened wallet address and portfolio balance section', async () => {
    await renderAuthenticatedHeader()

    const shortened = shortenAddress(AUTHENTICATED_HEADER_TEST_ACCOUNT)
    expect(screen.getByText(shortened)).toBeInTheDocument()
    expect(screen.getByTestId('portfolio-total-balance')).toBeInTheDocument()
  })

  it('should call openSettings when the settings control is pressed', async () => {
    const user = userEvent.setup()
    const openSettings = jest.fn()

    await renderAuthenticatedHeader({ openSettings })

    await user.click(screen.getByTestId(TestID.WalletSettings))
    expect(openSettings).toHaveBeenCalledTimes(1)
  })

  it('should show empty-wallet actions when portfolio balance is zero', async () => {
    // Portfolio USD comes from AdaptiveTokenBalancesProvider — subscribe only when drawer is open.
    await renderAuthenticatedHeader({
      apolloMocks: [createPortfolioBalancesApolloMock(0)],
      openDrawerOnMount: true,
    })

    await waitFor(() => {
      expect(screen.getByTestId(TestID.WalletBuyCrypto)).toBeInTheDocument()
    })
    expect(screen.getByTestId('portfolio-total-balance')).toBeInTheDocument()
    expect(screen.getByTestId(TestID.WalletBuyCrypto)).toHaveTextContent(/buy/i)
    expect(screen.queryByTestId('mini-portfolio-navbar')).not.toBeInTheDocument()
  })

  it('should show mini portfolio and header action tiles when portfolio balance is non-zero', async () => {
    await renderAuthenticatedHeader({
      apolloMocks: [createPortfolioBalancesApolloMock(42)],
      openDrawerOnMount: true,
    })

    await waitFor(
      () => {
        expect(screen.getByTestId('mini-portfolio-navbar')).toBeInTheDocument()
      },
      { timeout: 20_000 },
    )
    // Receive always mounts on the non-empty path; Buy is gated by `!isPathBlocked('/buy')`.
    expect(screen.getByTestId(TestID.WalletReceiveCrypto)).toBeInTheDocument()
    expect(screen.getByTestId(TestID.WalletBuyCrypto)).toBeInTheDocument()
  })

  it('should show unitag as primary label and shortened address as secondary when unitag exists', async () => {
    webTestQueryClient.setQueryData(
      [ReactQueryCacheKey.UnitagsApi, 'address', { address: AUTHENTICATED_HEADER_TEST_ACCOUNT }],
      { username: 'jestunitag', address: AUTHENTICATED_HEADER_TEST_ACCOUNT },
    )

    await renderAuthenticatedHeader()

    await waitFor(() => {
      expect(screen.getByText('jestunitag')).toBeInTheDocument()
    })

    const shortened = shortenAddress(AUTHENTICATED_HEADER_TEST_ACCOUNT)
    expect(screen.getByText(shortened)).toBeInTheDocument()
  })

  it('should navigate to /buy and close the account drawer when empty-wallet buy is clicked', async () => {
    const user = userEvent.setup()

    await renderAuthenticatedHeader({
      apolloMocks: [createPortfolioBalancesApolloMock(0)],
      openDrawerOnMount: true,
    })

    expect(screen.getByTestId('drawer-is-open')).toHaveTextContent('true')

    await waitFor(() => {
      expect(screen.getByTestId(TestID.WalletBuyCrypto)).toBeInTheDocument()
    })
    await user.click(screen.getByTestId(TestID.WalletBuyCrypto))

    await waitFor(() => {
      expect(screen.getByTestId('router-path')).toHaveTextContent('/buy')
      expect(screen.getByTestId('drawer-is-open')).toHaveTextContent('false')
    })
  })
})
