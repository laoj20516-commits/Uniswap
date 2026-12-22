import { describe, expect, it } from '@jest/globals'
import { countGraphqlResponseResultItems } from './graphqlE2eTrace.js'

describe('countGraphqlResponseResultItems', () => {
  it('should count PortfolioBalances token entries for empty detection', () => {
    expect(
      countGraphqlResponseResultItems(
        'PortfolioBalances',
        JSON.stringify({ data: { portfolios: [{ tokens: [] }] } }),
      ),
    ).toBe(0)
    expect(
      countGraphqlResponseResultItems(
        'PortfolioBalances',
        JSON.stringify({ data: { portfolios: [{ tokens: [{ id: '1' }] }] } }),
      ),
    ).toBe(1)
  })

  it('should count QuickTokenBalancesWeb tokenBalances across portfolios', () => {
    expect(
      countGraphqlResponseResultItems(
        'QuickTokenBalancesWeb',
        JSON.stringify({ data: { portfolios: [{ tokenBalances: [] }, { tokenBalances: [] }] } }),
      ),
    ).toBe(0)
    expect(
      countGraphqlResponseResultItems(
        'QuickTokenBalancesWeb',
        JSON.stringify({
          data: {
            portfolios: [
              { tokenBalances: [{ id: 'a' }] },
              { tokenBalances: [{ id: 'b' }, { id: 'c' }] },
            ],
          },
        }),
      ),
    ).toBe(3)
    expect(
      countGraphqlResponseResultItems(
        'QuickTokenBalancesWeb',
        JSON.stringify({ data: { quickTokenBalances: [{ id: 'a' }, { id: 'b' }] } }),
      ),
    ).toBe(2)
  })
})
