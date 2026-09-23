import type { StatsigLoadingStatus } from '@statsig/client-core'
import type { StatsigClient } from '@statsig/react-bindings'

type StatsigContextClient =
  | StatsigClient
  | { isNoop?: boolean; loadingStatus?: StatsigLoadingStatus }

/**
 * True when {@link StatsigContext} holds a mounted non-noop client (including during shutdown when
 * `loadingStatus` is `Uninitialized`). Used to decide whether Statsig React SDK hooks must run on
 * every render — skipping them when status flips breaks Rules of Hooks during provider teardown.
 */
export function isNonNoopStatsigProviderClient(
  client: StatsigContextClient | undefined | null,
): client is StatsigContextClient {
  if (!client) {
    return false
  }
  return (client as { isNoop?: boolean }).isNoop !== true
}

/**
 * {@link StatsigContext} defaults to {@link NoopEvaluationsClient} when no `StatsigProvider` is mounted.
 * React bindings log a warning if hooks run against that client — callers must use imperative
 * `getStatsigClient()` until a real provider client exists.
 */
export function hasRealStatsigProviderClient(
  client: StatsigContextClient | undefined | null,
): boolean {
  if (!isNonNoopStatsigProviderClient(client)) {
    return false
  }
  return client.loadingStatus !== 'Uninitialized'
}
