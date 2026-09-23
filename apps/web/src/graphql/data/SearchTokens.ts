import { ApolloError } from '@apollo/client'
import { useMemo } from 'react'
import {
  SearchTokensWebQuery,
  Token,
  useSearchTokensWebQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { isBackendSupportedChain } from 'uniswap/src/features/chains/utils'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
// Filters out results that are undefined, or where the token's chain is not supported in explore.
function isExploreSupportedToken(token: GqlSearchToken | undefined): token is Token {
  return token !== undefined && isBackendSupportedChain(token.chain)
}

export function useSearchTokensGql(searchQuery: string = ''): {
  data?: Token[]
  loading: boolean
  error?: ApolloError
  rawSearchTokensCount: number
  querySkipped: boolean
  searchRevampEnabled: boolean
} {
  const { gqlChains: chains } = useEnabledChains()
  const searchRevampEnabled = useFeatureFlag(FeatureFlags.SearchRevamp)
  const querySkipped = searchQuery === '' || searchRevampEnabled

  const { data, loading, error } = useSearchTokensWebQuery({
    variables: { searchQuery, chains, tokenSearchV2Enabled: true },
    skip: querySkipped, // if search revamp is enabled, we call useSearchTokens in `SearchModalResultsList` instead
    // Production default (cache-first). Playwright route stubs key by `searchQuery`; avoid
    // `network-only` — it forces loading=true on every mount/refetch and interacts badly with
    // SearchBarDropdown's SuspendConditionally (stale recent rows, missing active-query rows).
  })

  const sortedTokens = useMemo(
    () => data?.searchTokens?.filter(isExploreSupportedToken) ?? [],
    [data?.searchTokens],
  )

  return useMemo(
    () => ({
      data: sortedTokens,
      loading,
      error: error as ApolloError | undefined,
      rawSearchTokensCount: data?.searchTokens?.length ?? 0,
      querySkipped,
      searchRevampEnabled,
    }),
    [sortedTokens, loading, error, data?.searchTokens?.length, querySkipped, searchRevampEnabled],
  )
}

export type GqlSearchToken = NonNullable<NonNullable<SearchTokensWebQuery['searchTokens']>[number]>
