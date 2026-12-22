import { renderHook } from '@testing-library/react-native'
import { useLastBalancesReporter } from 'wallet/src/features/telemetry/hooks'

const mockedUsePortfolioBalancesQuery = jest.fn()
const mockedDispatch = jest.fn()

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useDispatch: (): typeof mockedDispatch => mockedDispatch,
  useSelector: (): undefined => undefined,
}))

jest.mock('uniswap/src/contexts/UniswapContext', () => ({
  useAccountMeta: jest.fn(() => undefined),
}))

jest.mock('wallet/src/features/wallet/hooks', () => ({
  useAccounts: jest.fn(() => ({})),
}))

jest.mock('wallet/src/features/accounts/useAccountListData', () => ({
  useAccountBalances: jest.fn(() => ({ balances: [], totalBalance: undefined })),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: jest.fn(() => ({ gqlChains: [] })),
}))

jest.mock('uniswap/src/features/dataApi/balances', () => ({
  usePortfolioValueModifiers: jest.fn(() => undefined),
}))

jest.mock('uniswap/src/data/balances/utils', () => ({
  useTotalBalancesUsdPerChain: jest.fn(() => undefined),
}))

jest.mock('utilities/src/time/timing', () => ({
  useInterval: jest.fn(),
}))

jest.mock('uniswap/src/features/accounts/reportBalancesForAnalytics', () => ({
  reportBalancesForAnalytics: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAppsFlyerEvent: jest.fn(() => Promise.resolve()),
}))

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => ({
  usePortfolioBalancesQuery: (...args: unknown[]): unknown =>
    mockedUsePortfolioBalancesQuery(...args),
}))

describe('useLastBalancesReporter', () => {
  beforeEach(() => {
    mockedUsePortfolioBalancesQuery.mockClear()
    mockedDispatch.mockClear()
  })

  it('should skip portfolio balances query when account address is missing', () => {
    renderHook(() => useLastBalancesReporter())

    expect(mockedUsePortfolioBalancesQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        fetchPolicy: 'cache-only',
        skip: true,
        variables: undefined,
      }),
    )
  })
})
