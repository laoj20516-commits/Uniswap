import type { PortfolioBalancesQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Canonical PortfolioBalances payload (Cypress `portfolio_balances.json`). */
export type PortfolioBalancesFixtureFile = {
  data: PortfolioBalancesQuery
}

/**
 * Validates Cypress JSON envelope and returns typed GraphQL data for tests.
 * Literal `__typename` strings in JSON are asserted at this boundary (same contract as cy.intercept).
 */
export function parsePortfolioBalancesFixtureFile(raw: unknown): PortfolioBalancesFixtureFile {
  if (!raw || typeof raw !== 'object' || !('data' in raw)) {
    throw new Error('portfolio_balances.json: expected top-level `{ data: ... }`')
  }

  const data = (raw as { data: unknown }).data
  if (!data || typeof data !== 'object') {
    throw new Error('portfolio_balances.json: `data` must be an object')
  }

  if (!('portfolios' in data)) {
    throw new Error('portfolio_balances.json: `data.portfolios` is required')
  }

  return { data: data as PortfolioBalancesQuery }
}
