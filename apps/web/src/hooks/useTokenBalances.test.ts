import { useTokenBalancesQuery } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { useTokenBalances } from 'hooks/useTokenBalances'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import {
  createMockApolloQueryLoading,
  createMockApolloQuerySuccess,
  createMockApolloQueryWithoutData,
} from 'test-utils/apolloQueryTestDoubles'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  Chain,
  PortfolioBalancesQuery,
  PortfolioBalancesQueryVariables,
  QuickTokenBalancesWebQuery,
  QuickTokenBalancesWebQueryVariables,
  TokenStandard,
  useQuickTokenBalancesWebQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('graphql/data/apollo/AdaptiveTokenBalancesProvider', () => ({
  ...jest.requireActual('graphql/data/apollo/AdaptiveTokenBalancesProvider'),
  // Production: always returns PortfolioBalancesQueryResult under provider (never undefined).
  useTokenBalancesQuery: jest.fn(),
}))

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => ({
  ...jest.requireActual('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'),
  useQuickTokenBalancesWebQuery: jest.fn(),
}))

type PortfolioTokenBalance = NonNullable<
  NonNullable<NonNullable<PortfolioBalancesQuery['portfolios']>[number]>['tokenBalances']
>[number]

function portfolioBalancesQueryData(
  tokenBalances: Array<NonNullable<PortfolioTokenBalance>>,
): PortfolioBalancesQuery {
  return {
    __typename: 'Query',
    portfolios: [
      {
        __typename: 'Portfolio',
        id: 'portfolio-1',
        tokenBalances,
      },
    ],
  }
}

function mockFullPortfolioSuccess(data: PortfolioBalancesQuery) {
  return createMockApolloQuerySuccess<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>(data)
}

function mockFullPortfolioLoading() {
  return createMockApolloQueryLoading<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>()
}

function mockFullPortfolioWithoutData() {
  return createMockApolloQueryWithoutData<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>()
}

function mockQuickWithoutData() {
  return createMockApolloQueryWithoutData<QuickTokenBalancesWebQuery, QuickTokenBalancesWebQueryVariables>()
}

function mockQuickLoading() {
  return createMockApolloQueryLoading<QuickTokenBalancesWebQuery, QuickTokenBalancesWebQueryVariables>()
}

describe('useTokenBalances', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x123',
        chainId: 1,
      }),
    )
    mocked(useTokenBalancesQuery).mockReturnValue(mockFullPortfolioWithoutData())
    mocked(useQuickTokenBalancesWebQuery).mockReturnValue(mockQuickWithoutData())
  })

  it('should return empty balances when loading', async () => {
    mocked(useTokenBalancesQuery).mockReturnValue(mockFullPortfolioLoading())
    mocked(useQuickTokenBalancesWebQuery).mockReturnValue(mockQuickLoading())

    const {
      result: {
        current: { loading, balanceList, balanceMap },
      },
    } = await renderHookAndFlush(() => useTokenBalances())
    expect(balanceMap).toEqual({})
    expect(loading).toEqual(true)
    expect(balanceList).toEqual([])
  })

  it('should return empty balances when user is not connected', async () => {
    mocked(useAccount).mockReturnValue(createMockAppAccountDisconnected())
    mocked(useTokenBalancesQuery).mockReturnValue(mockFullPortfolioWithoutData())
    mocked(useQuickTokenBalancesWebQuery).mockReturnValue(mockQuickWithoutData())
    const {
      result: {
        current: { loading, balanceList, balanceMap },
      },
    } = await renderHookAndFlush(() => useTokenBalances())
    expect(balanceMap).toEqual({})
    expect(loading).toEqual(false)
    expect(balanceList).toEqual([])
  })

  it('should return balance map when user is connected', async () => {
    mocked(useTokenBalancesQuery).mockReturnValue(
      mockFullPortfolioSuccess(
        portfolioBalancesQueryData([
          {
            __typename: 'TokenBalance',
            id: 'tb-usdc',
            quantity: 123,
            denominatedValue: {
              __typename: 'Amount',
              value: 123,
            },
            token: {
              __typename: 'Token',
              id: 'token-usdc',
              standard: TokenStandard.Erc20,
              address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              chain: Chain.Ethereum,
            },
          },
          {
            __typename: 'TokenBalance',
            id: 'tb-eth',
            quantity: 123,
            denominatedValue: {
              __typename: 'Amount',
              value: 123,
            },
            token: {
              __typename: 'Token',
              id: 'token-eth',
              standard: TokenStandard.Native,
              chain: Chain.Ethereum,
            },
          },
        ]),
      ),
    )
    const {
      result: {
        current: { balanceMap, loading },
      },
    } = await renderHookAndFlush(() => useTokenBalances())
    expect(balanceMap).toEqual({
      '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': {
        balance: 123,
        usdValue: 123,
      },
      '1-native': {
        balance: 123,
        usdValue: 123,
      },
    })
    expect(loading).toEqual(false)
  })

  it('should resolve ERC20 row with missing address as native per buildCurrency parity', async () => {
    // GraphQL codegen types `address` as `string | undefined` (not `null`). Wire `null` is
    // normalized the same way in `currencyKeyFromGraphQL` (covered in currencyKey.test.ts).
    mocked(useTokenBalancesQuery).mockReturnValue(
      mockFullPortfolioSuccess(
        portfolioBalancesQueryData([
          {
            __typename: 'TokenBalance',
            id: 'tb-native-mislabeled',
            quantity: 1,
            denominatedValue: { __typename: 'Amount', value: 1 },
            token: {
              __typename: 'Token',
              id: 'ETHEREUM:null',
              standard: TokenStandard.Erc20,
              address: undefined,
              chain: Chain.Ethereum,
            },
          },
        ]),
      ),
    )

    const {
      result: {
        current: { balanceMap },
      },
    } = await renderHookAndFlush(() => useTokenBalances())
    expect(balanceMap).toEqual({
      '1-native': {
        balance: 1,
        usdValue: 1,
      },
    })
  })

  it('should skip malformed ERC20 row with invalid contract address and leave balanceMap empty', async () => {
    mocked(useTokenBalancesQuery).mockReturnValue(
      mockFullPortfolioSuccess(
        portfolioBalancesQueryData([
          {
            __typename: 'TokenBalance',
            id: 'tb-bad',
            quantity: 1,
            denominatedValue: { __typename: 'Amount', value: 1 },
            token: {
              __typename: 'Token',
              id: 'bad-token',
              standard: TokenStandard.Erc20,
              address: 'not-a-valid-address',
              chain: Chain.Ethereum,
            },
          },
        ]),
      ),
    )

    const {
      result: {
        current: { balanceMap, balanceList },
      },
    } = await renderHookAndFlush(() => useTokenBalances())
    expect(balanceMap).toEqual({})
    expect(balanceList).toHaveLength(1)
  })
})
