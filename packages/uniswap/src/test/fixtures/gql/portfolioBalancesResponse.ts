import type { PortfolioBalancesPerChainInput } from 'uniswap/src/data/balances/utils'
import {
  Chain,
  PortfolioBalancesQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

import portfolioBalancesFixture from 'uniswap/../../apps/web/cypress/fixtures/portfolio_balances.json'
import { parsePortfolioBalancesFixtureFile } from 'uniswap/src/test/fixtures/gql/parsePortfolioBalancesFixture'

export const portfolioBalancesQueryData: PortfolioBalancesQuery =
  parsePortfolioBalancesFixtureFile(portfolioBalancesFixture).data

type PortfolioBalancesFixturePortfolio = NonNullable<
  NonNullable<PortfolioBalancesQuery['portfolios']>[number]
>

export type PortfolioBalancesFixtureTokenBalance = NonNullable<
  NonNullable<PortfolioBalancesFixturePortfolio['tokenBalances']>[number]
>

/** Full Cypress fixture as hook input (all `tokenBalances` from `portfolio_balances.json`). */
export function fullPortfolioBalancesPerChainInput(): PortfolioBalancesPerChainInput {
  return {
    data: {
      __typename: 'Query',
      portfolios: portfolioBalancesQueryData.portfolios ?? [],
    },
  }
}

/** Override `tokenBalances` on the first portfolio row (pass `undefined` for the missing-balances case). */
export function portfolioBalancesPerChainInputWithTokenBalances(
  tokenBalances: PortfolioBalancesFixtureTokenBalance[] | undefined,
): PortfolioBalancesPerChainInput {
  const portfolio = portfolioBalancesQueryData.portfolios?.[0]
  const portfolios: NonNullable<PortfolioBalancesQuery['portfolios']> = portfolio
    ? [{ ...portfolio, tokenBalances }]
    : []

  return {
    data: {
      __typename: 'Query',
      portfolios,
    },
  }
}

/** Visible USD totals per chain from the Cypress fixture (production-shaped GraphQL). */
export function expectedPerChainTotalsFromPortfolioBalancesFixture(
  gqlChains: Chain[],
): Record<string, number> {
  const tokenBalances = portfolioBalancesQueryData.portfolios?.[0]?.tokenBalances ?? []

  return gqlChains.reduce((chainAcc, chain) => {
    chainAcc[chain] =
      tokenBalances.reduce((balanceAcc, tokenBalance) => {
        if (tokenBalance?.token?.chain === chain && !tokenBalance.isHidden) {
          return balanceAcc + (tokenBalance.denominatedValue?.value ?? 0)
        }
        return balanceAcc
      }, 0) ?? 0
    return chainAcc
  }, {} as Record<string, number>)
}
