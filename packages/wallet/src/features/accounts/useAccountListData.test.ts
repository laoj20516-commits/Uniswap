import { NetworkStatus } from '@apollo/client'
import { act, waitFor } from '@testing-library/react-native'
import {
  Currency,
  Portfolio,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { portfolio } from 'uniswap/src/test/fixtures'
import { amount } from 'uniswap/src/test/fixtures/gql/amounts'
import {
  SAMPLE_SEED_ADDRESS_1,
  SAMPLE_SEED_ADDRESS_2,
} from 'uniswap/src/test/fixtures/gql/assets/constants'
import { portfolioBalancesGraphQLErrorResolvers, queryResolvers } from 'uniswap/src/test/utils'
import {
  useAccountBalances,
  useAccountListData,
} from 'wallet/src/features/accounts/useAccountListData'
import { renderHookWithProviders } from 'wallet/src/test/render'

const ACCOUNT_LIST_GQL_ERROR = 'account list query failed'

function pendingPortfolios(): Promise<[]> {
  return new Promise(() => {})
}

async function flushPendingReactUpdates(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
}

function portfolioWithUsdValue(ownerAddress: Address, value: number): Portfolio {
  return portfolio({
    ownerAddress,
    tokenBalancesCount: 0,
    activitiesCount: 0,
    tokensTotalDenominatedValue: amount({ value, currency: Currency.Usd }),
  })
}

function ownerAddressesAt(
  args: Record<string, unknown>,
  index0: 0 | 1,
  index1: 0 | 1,
): [Address, Address] {
  const ownerAddresses = args.ownerAddresses as Address[]
  const first = ownerAddresses[index0]
  const second = ownerAddresses[index1]
  if (!first || !second) {
    throw new Error('expected two owner addresses in portfolios resolver args')
  }
  return [first, second]
}

describe(useAccountListData, () => {
  it('should return loading while AccountList portfolios are in flight', () => {
    const { resolvers } = queryResolvers({ portfolios: pendingPortfolios })
    const { result, unmount } = renderHookWithProviders(
      () => useAccountListData({ addresses: [SAMPLE_SEED_ADDRESS_1 as Address] }),
      { resolvers },
    )

    try {
      expect(result.current.loading).toBe(true)
      expect(result.current.networkStatus).toBe(NetworkStatus.loading)
      expect(result.current.data).toBeUndefined()
    } finally {
      unmount()
    }
  })

  it('should pass ownerAddresses and valueModifiers to portfolios resolver', async () => {
    const portfolios = jest.fn((_parent: unknown, args: Record<string, unknown>) => {
      const ownerAddresses = args.ownerAddresses as Address[]
      return ownerAddresses.map((ownerAddress) => portfolioWithUsdValue(ownerAddress, 1))
    })
    const { resolvers } = queryResolvers({ portfolios })
    renderHookWithProviders(
      () =>
        useAccountListData({
          addresses: [SAMPLE_SEED_ADDRESS_1 as Address, SAMPLE_SEED_ADDRESS_2 as Address],
        }),
      { resolvers },
    )

    await waitFor(() => {
      expect(portfolios).toHaveBeenCalled()
    })

    const lastCall = portfolios.mock.calls.at(-1) as [unknown, Record<string, unknown>] | undefined
    expect(lastCall).toBeDefined()
    expect(lastCall![1]).toEqual(
      expect.objectContaining({
        ownerAddresses: [SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2],
        chains: expect.arrayContaining(['ETHEREUM']),
        valueModifiers: expect.arrayContaining([
          expect.objectContaining({ ownerAddress: SAMPLE_SEED_ADDRESS_1 }),
          expect.objectContaining({ ownerAddress: SAMPLE_SEED_ADDRESS_2 }),
        ]),
      }),
    )
    await flushPendingReactUpdates()
  })

  it('should surface GraphQL errors through the production Apollo link chain', async () => {
    const { result } = renderHookWithProviders(
      () => useAccountListData({ addresses: [SAMPLE_SEED_ADDRESS_1 as Address] }),
      { resolvers: portfolioBalancesGraphQLErrorResolvers(ACCOUNT_LIST_GQL_ERROR) },
    )

    await waitFor(() => {
      expect(result.current.error).toBeDefined()
      expect(result.current.error?.message).toContain(ACCOUNT_LIST_GQL_ERROR)
      expect(result.current.loading).toBe(false)
    })
    await flushPendingReactUpdates()
  })
})

describe(useAccountBalances, () => {
  it('should return empty balances when portfolios are missing', async () => {
    const { resolvers } = queryResolvers({ portfolios: () => [] })
    const { result } = renderHookWithProviders(
      () => useAccountBalances({ addresses: [SAMPLE_SEED_ADDRESS_1 as Address] }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual({ balances: [], totalBalance: 0 })
    })
    await flushPendingReactUpdates()
  })

  it('should map portfolio USD totals per address and sum totalBalance', async () => {
    const portfolios = jest.fn((_parent: unknown, args: Record<string, unknown>): Portfolio[] => {
      const [first, second] = ownerAddressesAt(args, 0, 1)
      return [portfolioWithUsdValue(first, 100), portfolioWithUsdValue(second, 250)]
    })
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(
      () =>
        useAccountBalances({
          addresses: [SAMPLE_SEED_ADDRESS_1 as Address, SAMPLE_SEED_ADDRESS_2 as Address],
        }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual({ balances: [100, 250], totalBalance: 350 })
    })
    await flushPendingReactUpdates()
  })

  it('should ignore portfolios without a numeric tokensTotalDenominatedValue', async () => {
    // Only one portfolio row returned (no USD row for the first address); schema mocks must not apply.
    const portfolios = jest.fn((): Portfolio[] => [
      portfolioWithUsdValue(SAMPLE_SEED_ADDRESS_2 as Address, 42),
    ])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(
      () =>
        useAccountBalances({
          addresses: [SAMPLE_SEED_ADDRESS_1 as Address, SAMPLE_SEED_ADDRESS_2 as Address],
        }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual({ balances: [42], totalBalance: 42 })
    })
    await flushPendingReactUpdates()
  })
})
