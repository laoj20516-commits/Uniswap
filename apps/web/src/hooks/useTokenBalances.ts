import { useTokenBalancesQuery } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { PortfolioBalance } from 'graphql/data/portfolios'
import { useAccount } from 'hooks/useAccount'
import { TokenBalances } from 'lib/hooks/useTokenList/sorting'
import { useMemo } from 'react'
import { recordE2eIssue } from 'tracing/e2eTraceCollector'
import {
  QuickTokenBalancePartsFragment,
  useQuickTokenBalancesWebQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { TokenStandard } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { isNativeCurrencyAddress } from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'
import { currencyKeyFromGraphQL } from 'utils/currencyKey'
import type { E2eJsonObject } from 'utilities/src/e2e/types'

const PORTFOLIO_TOKEN_IDENTITY_INVALID = 'PORTFOLIO_TOKEN_IDENTITY_INVALID'

function portfolioTokenRowE2eContext(
  token: QuickTokenBalancePartsFragment['token'] | PortfolioBalance['token'] | null | undefined,
): E2eJsonObject {
  if (!token) {
    return { token: null }
  }
  return {
    token: {
      id: token.id,
      chain: token.chain,
      ...(token.standard !== undefined ? { standard: String(token.standard) } : {}),
      ...(token.address !== undefined ? { address: token.address } : {}),
    },
  } satisfies E2eJsonObject
}

function logMalformedPortfolioTokenRow(
  token: QuickTokenBalancePartsFragment['token'] | PortfolioBalance['token'] | null | undefined,
  error: unknown,
): void {
  const tokenSnapshot = token
    ? {
        id: token.id,
        chain: token.chain,
        standard: token.standard,
        address: token.address,
      }
    : null
  getLogger().error(error instanceof Error ? error : new Error(String(error)), {
    tags: { file: 'useTokenBalances', function: 'logMalformedPortfolioTokenRow' },
    extra: {
      message: 'malformed portfolio token row from GraphQL',
      token: tokenSnapshot,
    },
  })
  recordE2eIssue({
    severity: 'error',
    code: PORTFOLIO_TOKEN_IDENTITY_INVALID,
    message: 'Portfolio token row failed currencyKeyFromGraphQL',
    context: portfolioTokenRowE2eContext(token),
  })
}

/**
 * Returns the user's token balances via graphql as a map and list.
 */
export function useTokenBalances({ cacheOnly }: { cacheOnly?: boolean } = {}): {
  balanceMap: TokenBalances
  balanceList: readonly (QuickTokenBalancePartsFragment | PortfolioBalance | undefined)[]
  loading: boolean
} {
  const account = useAccount()
  const { gqlChains } = useEnabledChains()

  // Quick result is always available at pageload, but never refetched when stale
  const quickQueryResult = useQuickTokenBalancesWebQuery({
    variables: {
      ownerAddress: account.address ?? '',
      chains: gqlChains,
    },
    skip: !account.address,
    fetchPolicy: 'cache-first',
  })
  // Full query result is not available at pageload, but is refetched when needed in UI.
  // useTokenBalancesQuery always returns PortfolioBalancesQueryResult under TokenBalancesProvider (throws outside).
  const fullQueryResult = useTokenBalancesQuery({ cacheOnly })
  // Prefer full portfolio data when present; otherwise fall back to the quick pageload query.
  const { data, loading } = fullQueryResult.data ? fullQueryResult : quickQueryResult

  return useMemo(() => {
    const balanceList = data?.portfolios?.[0]?.tokenBalances ?? []
    const balanceMap =
      balanceList?.reduce((balanceMap, tokenBalance) => {
        if (!tokenBalance?.token) {
          return balanceMap
        }

        const token = tokenBalance.token
        const chainId = fromGraphQLChain(token.chain)
        const standardUpper = token.standard ? String(token.standard).toUpperCase() : ''
        const looksErc20 =
          standardUpper === TokenStandard.Erc20 || standardUpper === 'ERC20'
        if (
          looksErc20 &&
          chainId != null &&
          isNativeCurrencyAddress(chainId, token.address ?? null)
        ) {
          getLogger().warn(
            'useTokenBalances',
            'useTokenBalances',
            'GraphQL token standard ERC20 but address is native-empty',
            {
              tokenId: token.id,
              chain: token.chain,
              address: token.address,
            },
          )
        }

        let key: string
        try {
          key = currencyKeyFromGraphQL({
            id: token.id,
            address: token.address,
            chain: token.chain,
            standard: token.standard,
          })
        } catch (error) {
          logMalformedPortfolioTokenRow(token, error)
          // Aligned with packages/uniswap usePortfolioBalances: skip rows buildCurrency cannot resolve.
          return balanceMap
        }
        const usdValue = tokenBalance.denominatedValue?.value ?? 0
        const balance = tokenBalance.quantity ?? 0
        balanceMap[key] = { usdValue, balance }
        return balanceMap
      }, {} as TokenBalances) ?? {}
    return { balanceMap, balanceList, loading }
  }, [data?.portfolios, loading])
}
