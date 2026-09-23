import {
  AUTHENTICATED_HEADER_TEST_ACCOUNT,
  createPortfolioBalancesApolloMock,
} from 'components/AccountDrawer/authenticatedHeaderTestFixtures'
import { waitFor } from '@testing-library/react'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { usePortfolioTotalValue } from 'uniswap/src/features/dataApi/balances'

describe('authenticatedHeaderTestFixtures', () => {
  it('should supply a PortfolioBalances Apollo mock with the requested USD total', async () => {
    const { result } = await renderHookAndFlush(
      () => usePortfolioTotalValue({ address: AUTHENTICATED_HEADER_TEST_ACCOUNT }),
      { apolloMocks: [createPortfolioBalancesApolloMock(42)] },
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.data?.balanceUSD).toBe(42)
    })
  })
})
