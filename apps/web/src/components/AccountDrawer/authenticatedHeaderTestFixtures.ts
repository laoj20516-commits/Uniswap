import type { MockedResponse } from '@apollo/client/testing'
import { PortfolioBalancesDocument } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { assume0xAddress } from 'utils/wagmi'

/** Stable EVM address for Account Drawer header tests. */
export const AUTHENTICATED_HEADER_TEST_ACCOUNT = assume0xAddress(
  '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
)

export function createPortfolioBalancesApolloMock(balanceUSD: number): MockedResponse {
  return {
    request: { query: PortfolioBalancesDocument },
    variableMatcher: () => true,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        portfolios: [
          {
            __typename: 'Portfolio',
            id: `portfolio-${AUTHENTICATED_HEADER_TEST_ACCOUNT}`,
            tokensTotalDenominatedValue: { __typename: 'Amount', value: balanceUSD },
            tokensTotalDenominatedValueChange: {
              __typename: 'AmountChange',
              absolute: { __typename: 'Amount', value: 1.25 },
              percentage: { __typename: 'Amount', value: 2.5 },
            },
            tokenBalances: [],
          },
        ],
      },
    },
  }
}
