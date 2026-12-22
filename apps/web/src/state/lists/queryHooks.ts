/**
 * TanStack Query hooks for token lists.
 * Replaces Redux-based useAllLists / useFetchListCallback.
 */

import { queryOptions, useQueries, useQuery } from '@tanstack/react-query'
import { TOKEN_LIST_FETCH_URLS } from 'constants/lists'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { fetchTokenListByUrl } from 'state/lists/api'

const FIVE_MINUTES_MS = 5 * 60 * 1000
const TEN_MINUTES_MS = 10 * 60 * 1000

function getTokenListQueryOptions(listUrl: string) {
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

/**
 * Fetches every URL in {@link TOKEN_LIST_FETCH_URLS}（无后端时为三份 cron 镜像；有后端时仅 default API）。
 */
export function useInactiveTokenListsQueries() {
  return useQueries({
    queries: TOKEN_LIST_FETCH_URLS.map((listUrl) => getTokenListQueryOptions(listUrl)),
  })
}

/**
 * Returns the default token list URL.
 * Use this when you need the URL without subscribing to the query.
 */
export function useDefaultListUrl(): string {
  return TOKEN_LIST_FETCH_URLS[0]
}
