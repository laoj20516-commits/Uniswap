import { fireEvent, screen, waitFor } from '@testing-library/react'
import {
  PrefetchBalancesWrapper,
  useTokenBalancesQuery,
} from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { createMockApolloQueryLoading } from 'test-utils/apolloQueryTestDoubles'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush, renderAndFlush } from 'test-utils/renderAndFlush'
import { Flex } from 'ui/src'
import type {
  PortfolioBalancesQuery,
  PortfolioBalancesQueryVariables,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const mockLazyFetch = jest.fn()
const mockBalanceQueryResponse = [
  mockLazyFetch,
  createMockApolloQueryLoading<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>(),
] as const

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts', () => ({
  ...jest.requireActual(
    'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts',
  ),
  usePortfolioBalancesLazyQuery: () => mockBalanceQueryResponse,
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

describe('TokenBalancesProvider', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0xaddress1',
        chainId: UniverseChainId.Mainnet,
      }),
    )
  })

  it('TokenBalancesProvider should not fetch balances without calls to useOnAssetActivitySubscription', async () => {
    await renderAndFlush(<Flex />)
    await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(0))
  })

  describe('useTokenBalancesQuery', () => {
    it('should only refetch balances when stale', async () => {
      const { rerender, unmount } = await renderHookAndFlush(() => useTokenBalancesQuery())

      // Rendering useTokenBalancesQuery should trigger a fetch
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))

      // Rerender to clear staleness
      rerender()

      // Unmounting the hooks should not trigger any fetches
      unmount()
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))
    })

    it('should use cached balances across multiple hook calls', async () => {
      await renderHookAndFlush(() => ({
        hook1: useTokenBalancesQuery(),
        hook2: useTokenBalancesQuery(),
      }))

      // Rendering useTokenBalancesQuery twice should only trigger one fetch
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))
    })

    it('should refetch when account changes', async () => {
      const { rerender } = await renderHookAndFlush(() => useTokenBalancesQuery())

      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))

      // Rerender to clear staleness
      rerender()

      // Balances should refetch when account changes
      mocked(useAccount).mockReturnValue(
        createMockAppAccountConnected({
          address: '0xaddress2',
          chainId: UniverseChainId.Mainnet,
        }),
      )
      rerender()

      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(2))
    })

    it('should refetch when chain changes with the same address', async () => {
      const { rerender } = await renderHookAndFlush(() => useTokenBalancesQuery())

      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))

      rerender()

      mocked(useAccount).mockReturnValue(
        createMockAppAccountConnected({
          address: '0xaddress1',
          chainId: UniverseChainId.Polygon,
        }),
      )
      rerender()

      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(2))
    })
  })

  describe('PrefetchBalancesWrapper', () => {
    it('should fetch balances when a PrefetchBalancesWrapper is hovered', async () => {
      const { rerender } = await renderAndFlush(
        <PrefetchBalancesWrapper>
          <>hi</>
        </PrefetchBalancesWrapper>,
      )
      const wrappedComponent = screen.getByText('hi')

      // Rerender to account for initial stale flag being set
      rerender(
        <PrefetchBalancesWrapper>
          <>hi</>
        </PrefetchBalancesWrapper>,
      )

      // Should not fetch balances before hover
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(0))

      // Hovering component should trigger a fetch
      fireEvent.mouseEnter(wrappedComponent)
      fireEvent.mouseLeave(wrappedComponent)
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))

      // Subsequent hover should not trigger a fetch
      fireEvent.mouseEnter(wrappedComponent)
      fireEvent.mouseLeave(wrappedComponent)
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))

      // Subsequent hover should trigger a fetch if the subscription has updated
      mocked(useAccount).mockReturnValue(
        createMockAppAccountConnected({
          address: '0xaddress2',
          chainId: UniverseChainId.Mainnet,
        }),
      )
      rerender(
        <PrefetchBalancesWrapper>
          <>hi</>
        </PrefetchBalancesWrapper>,
      )
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(1))
      fireEvent.mouseEnter(wrappedComponent)
      fireEvent.mouseLeave(wrappedComponent)
      await waitFor(() => expect(mockLazyFetch).toHaveBeenCalledTimes(2))
    })
  })
})

