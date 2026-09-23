import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { reactQueryGcTimeMs } from 'utilities/src/time/time'

/**
 * This is a wrapper around react-query's `useQuery` that immediately clears the cache if the data is older than `gcTime`,
 * even for active queries.
 *
 * react-query's garbage collection only runs once a query becomes inactive (the timer starts running the moment a query unmounts).
 * There are some endpoints (for example, swap quotes) where we want to be able to use a stale-while-revalidate approach (using `staleTime`)
 * for very short periods of time, while at the same time we want to make sure we never use stale data if it's older than the `gcTime`.
 */
export function useQueryWithImmediateGarbageCollection<T>(
  {
    immediateGcTime,
    ...queryArgs
  }: Omit<Parameters<typeof useQuery<T>>[0], 'gcTime'> & { immediateGcTime?: number },
  customQueryClient?: Parameters<typeof useQuery<T>>[1],
): ReturnType<typeof useQuery<T>> {
  const defaultQueryClient = useQueryClient()
  const queryClient = customQueryClient ?? defaultQueryClient

  const { queryKey, queryFn } = queryArgs
  const skip = queryFn === skipToken
  const effectiveImmediateGcTime =
    immediateGcTime != null ? reactQueryGcTimeMs(immediateGcTime) : undefined

  const result = useQuery<T>({ ...queryArgs, gcTime: effectiveImmediateGcTime }, queryClient)
  const { dataUpdatedAt } = result

  useEffect(() => {
    if (skip || !effectiveImmediateGcTime) {
      return undefined
    }

    const timeSinceLastUpdate = Date.now() - dataUpdatedAt

    const timeout = setTimeout(() => {
      const state = queryClient.getQueryCache().find({ queryKey })?.state

      if (!state) {
        getLogger().debug(
          'TradingApiClient.ts',
          'useQueryWithImmediateGarbageCollection',
          'Cache not found',
          { queryKey },
        )
        return
      }

      const { data, dataUpdatedAt: latestDataUpdatedAt, fetchStatus } = state

      if (!data || fetchStatus === 'fetching') {
        // We do not want to clear the cache if the query is currently being fetched,
        // or else we could end up in an infite loop of clearing and refetching.
        return
      }

      const latestTimeSinceLastUpdate = Date.now() - latestDataUpdatedAt

      if (latestTimeSinceLastUpdate >= effectiveImmediateGcTime) {
        getLogger().debug(
          'TradingApiClient.ts',
          'useQueryWithImmediateGarbageCollection',
          'Clearing stale data',
          {
            queryKey,
            immediateGcTime: effectiveImmediateGcTime,
            latestDataUpdatedAt,
            latestTimeSinceLastUpdate,
            state,
          },
        )

        queryClient.removeQueries({ queryKey, exact: true })
      }
    }, effectiveImmediateGcTime - timeSinceLastUpdate)

    return (): void => {
      clearTimeout(timeout)
    }
  }, [dataUpdatedAt, effectiveImmediateGcTime, queryClient, queryKey, skip])

  return result
}
