import { useTotalBalancesUsdPerChain } from 'uniswap/src/data/balances/utils'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  expectedPerChainTotalsFromPortfolioBalancesFixture,
  fullPortfolioBalancesPerChainInput,
  portfolioBalancesPerChainInputWithTokenBalances,
  portfolioBalancesQueryData,
  type PortfolioBalancesFixtureTokenBalance,
} from 'uniswap/src/test/fixtures/gql/portfolioBalancesResponse'
import { renderHook } from 'uniswap/src/test/test-utils'

const mockUseEnabledChains = jest.fn()

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: (): ReturnType<typeof mockUseEnabledChains> => mockUseEnabledChains(),
}))

function tokenBalanceOnChain(
  chain: Chain,
  isHidden: boolean,
): PortfolioBalancesFixtureTokenBalance | undefined {
  return portfolioBalancesQueryData.portfolios?.[0]?.tokenBalances?.find(
    (tokenBalance) => tokenBalance?.token?.chain === chain && tokenBalance.isHidden === isHidden,
  )
}

describe(useTotalBalancesUsdPerChain, () => {
  beforeEach(() => {
    mockUseEnabledChains.mockReturnValue({
      gqlChains: [Chain.Ethereum, Chain.Polygon],
    })
  })

  it('should return undefined when portfolio tokenBalances are missing', () => {
    const { result } = renderHook(() =>
      useTotalBalancesUsdPerChain(portfolioBalancesPerChainInputWithTokenBalances(undefined)),
    )

    expect(result.current).toBeUndefined()
  })

  it('should return undefined when portfolios array is empty', () => {
    const { result } = renderHook(() =>
      useTotalBalancesUsdPerChain({
        data: { __typename: 'Query', portfolios: [] },
      }),
    )

    expect(result.current).toBeUndefined()
  })

  it('should sum visible token balances per enabled gql chain using portfolio_balances fixture', () => {
    const ethereumBalance = tokenBalanceOnChain(Chain.Ethereum, false)
    const polygonBalance = tokenBalanceOnChain(Chain.Polygon, false)
    const hiddenEthereumBalance = tokenBalanceOnChain(Chain.Ethereum, true)

    const input = portfolioBalancesPerChainInputWithTokenBalances(
      [ethereumBalance, polygonBalance, hiddenEthereumBalance].filter(
        (balance): balance is PortfolioBalancesFixtureTokenBalance => !!balance,
      ),
    )
    const { result } = renderHook(() => useTotalBalancesUsdPerChain(input))

    const ethereumTotal = ethereumBalance?.denominatedValue?.value ?? 0
    const polygonTotal = polygonBalance?.denominatedValue?.value ?? 0

    expect(result.current).toEqual({
      [Chain.Ethereum]: ethereumTotal,
      [Chain.Polygon]: polygonTotal,
    })
  })

  it('should match per-chain totals from the full Cypress portfolio_balances.json fixture', () => {
    const { result } = renderHook(() =>
      useTotalBalancesUsdPerChain(fullPortfolioBalancesPerChainInput()),
    )

    const expected = expectedPerChainTotalsFromPortfolioBalancesFixture([
      Chain.Ethereum,
      Chain.Polygon,
    ])

    expect(result.current).toEqual(expected)
  })

  it('should recompute totals when portfolio tokenBalances change', () => {
    const ethereumBalance = tokenBalanceOnChain(Chain.Ethereum, false)
    const { result: initialResult } = renderHook(() =>
      useTotalBalancesUsdPerChain(
        portfolioBalancesPerChainInputWithTokenBalances(
          ethereumBalance ? [ethereumBalance] : undefined,
        ),
      ),
    )

    const initialEthereumTotal = ethereumBalance?.denominatedValue?.value ?? 0

    expect(initialResult.current).toEqual({
      [Chain.Ethereum]: initialEthereumTotal,
      [Chain.Polygon]: 0,
    })

    const polygonBalance = tokenBalanceOnChain(Chain.Polygon, false)
    const { result: updatedResult } = renderHook(() =>
      useTotalBalancesUsdPerChain(
        portfolioBalancesPerChainInputWithTokenBalances(
          [ethereumBalance, polygonBalance].filter(
            (balance): balance is PortfolioBalancesFixtureTokenBalance => !!balance,
          ),
        ),
      ),
    )

    expect(updatedResult.current).toEqual({
      [Chain.Ethereum]: initialEthereumTotal,
      [Chain.Polygon]: polygonBalance?.denominatedValue?.value ?? 0,
    })
  })

  it('should zero chains with no matching visible token balances', () => {
    mockUseEnabledChains.mockReturnValue({ gqlChains: [Chain.Ethereum, Chain.Arbitrum] })

    const arbitrumBalance = tokenBalanceOnChain(Chain.Arbitrum, false)
    const { result } = renderHook(() =>
      useTotalBalancesUsdPerChain(
        portfolioBalancesPerChainInputWithTokenBalances(
          arbitrumBalance ? [arbitrumBalance] : undefined,
        ),
      ),
    )

    expect(result.current).toEqual({
      [Chain.Ethereum]: 0,
      [Chain.Arbitrum]: arbitrumBalance?.denominatedValue?.value ?? 0,
    })
  })
})
