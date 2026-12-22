/**
 * Prefetches and keeps the default token list fresh via TanStack Query.
 * Replaces the Redux-based ListsUpdater.
 */

import { useInactiveTokenListsQueries } from 'state/lists/queryHooks'

export default function ListsQueryUpdater(): null {
  // 与 constants/lists TOKEN_LIST_FETCH_URLS 一致：无后端时预热三份列表；有后端时仅 default API
  useInactiveTokenListsQueries()

  return null
}
