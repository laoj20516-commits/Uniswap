/**
 * Prefetches and keeps the default token list fresh via TanStack Query.
 * Replaces the Redux-based ListsUpdater.
 */

import { useDefaultTokenListQuery } from 'state/lists/queryHooks'

export default function ListsQueryUpdater(): null {
  // Fetch and cache the default token list. useQuery handles:
  // - Initial fetch
  // - refetchInterval (10min)
  // - staleTime (5min)
  useDefaultTokenListQuery()

  return null
}
