import { QueryClient } from '@tanstack/react-query'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { ONE_DAY_MS, ONE_SECOND_MS } from 'utilities/src/time/time'

/**
 * Default `gcTime` when a query does not set its own.
 *
 * **Production:** unused cache is kept ~1 day so navigate-away/back avoids refetch; queries with
 * different retention should set `gcTime` (e.g. `REACT_QUERY_GC_TIME_MS` from `utilities`).
 *
 * **Tests (`NODE_ENV === 'test'`):** default `gcTime` is `0` so TanStack does not schedule long
 * `setTimeout` GC timers after unmount (avoids Jest `--detectOpenHandles` noise). This is only the
 * default — **per-query `gcTime` still wins** if you pass it on `useQuery` / `queryClient.prefetchQuery`.
 *
 * **Teardown:** jest suites still call `SharedQueryClient.cancelQueries` + `clear()` after each test
 * (`packages/uniswap/jest-setup-after-env.js`, `apps/extension/jest-setup-after-env.js`) so client
 * state does not leak across cases; short default `gcTime` complements that.
 *
 * **Per-query production GC:** prefer `REACT_QUERY_GC_TIME_MS` or `reactQueryGcTimeMs(duration)` so Jest
 * does not schedule multi-day timers while production keeps long-lived caches.
 *
 * **Simulating long cache in one test:** pass an explicit large `gcTime`, e.g.
 * `useQuery({ ..., gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS })`.
 */
const defaultQueryGcTimeMs = process.env.NODE_ENV === 'test' ? 0 : ONE_DAY_MS

/** Use in tests that intentionally mimic production-like GC delay; default test `gcTime` is `0`. */
export const LONG_QUERY_GC_TIME_MS_FOR_TESTS = ONE_DAY_MS

export const SharedQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Ideally, these default values should never be used.
      // Each query should set its own `staleTime` and `gcTime` depending on how often the data is expected to change,
      // and how important it is to keep the data fresh every time a component mounts.
      staleTime: 15 * ONE_SECOND_MS,
      gcTime: defaultQueryGcTimeMs,
      // Retry once, only if the error is a 500 fetch error.
      retry: (failureCount, error): boolean => {
        if (failureCount < 2 && error instanceof FetchError && error.response?.status === 500) {
          return true
        }

        return false
      },
    },
  },
})
