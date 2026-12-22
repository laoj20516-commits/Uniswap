import { useMemo } from 'react'
import type { PortfolioBalancesQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'

export type PortfolioBalancesPerChainInput = {
  data?: PortfolioBalancesQuery | null
}

/**
 * Derives total balances in USD per chain from portfolio query data.
 */
export function useTotalBalancesUsdPerChain(
  portfolioBalances: PortfolioBalancesPerChainInput,
): Record<string, number> | undefined {
  const { gqlChains } = useEnabledChains()
  const portfolios = portfolioBalances.data?.portfolios

  return useMemo(() => {
    const tokenBalances = portfolios?.[0]?.tokenBalances
    if (!tokenBalances) {
      return undefined
    }

    return gqlChains.reduce((chainAcc, chain) => {
      chainAcc[chain] =
        tokenBalances.reduce((balanceAcc, tokenBalance) => {
          if (tokenBalance?.token?.chain === chain && !tokenBalance.isHidden) {
            return balanceAcc + (tokenBalance.denominatedValue?.value || 0)
          }
          return balanceAcc
        }, 0) || 0
      return chainAcc
    }, {} as Record<string, number>)
  }, [portfolios, gqlChains])
}
