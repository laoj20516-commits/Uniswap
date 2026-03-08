/**
 * TanStack Query hooks for token lists.
 * Replaces Redux-based useAllLists / useFetchListCallback.
 */

import { queryOptions, useQuery } from '@tanstack/react-query'
import { DEFAULT_INACTIVE_LIST_URLS } from 'constants/lists'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { fetchTokenListByUrl } from 'state/lists/api'

const FIVE_MINUTES_MS = 5 * 60 * 1000
const TEN_MINUTES_MS = 10 * 60 * 1000

export function getTokenListQueryOptions(listUrl: string) {
  return queryOptions({
    queryKey: [ReactQueryCacheKey.TokenList, listUrl],
    queryFn: () => fetchTokenListByUrl(listUrl),
    staleTime: FIVE_MINUTES_MS,
    gcTime: TEN_MINUTES_MS * 6, // 1 hour
    refetchInterval: TEN_MINUTES_MS,
    refetchIntervalInBackground: true,
  })
}

export function useTokenListQuery(listUrl: string, options?: { enabled?: boolean }) {
  const queryOptions = getTokenListQueryOptions(listUrl)
  return useQuery({
    ...queryOptions,
    enabled: options?.enabled !== false,
  })
}

export function useDefaultTokenListQuery() {
  const listUrl = DEFAULT_INACTIVE_LIST_URLS[0]
  return useTokenListQuery(listUrl)
}

/**
 * Returns the default token list URL.
 * Use this when you need the URL without subscribing to the query.
 */
export function useDefaultListUrl(): string {
  return DEFAULT_INACTIVE_LIST_URLS[0]
}
