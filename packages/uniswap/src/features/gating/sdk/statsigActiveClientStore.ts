import type { StatsigClient } from '@statsig/react-bindings'

/**
 * Active Statsig client from {@link LocalBootstrappedStatsigInit} / `StatsigProvider`.
 * DevFlags overrides must refresh this instance — not `StatsigClient.instance(apiKey)`.
 */
let activeRuntimeStatsigClient: StatsigClient | undefined

export function setActiveRuntimeStatsigClient(client: StatsigClient | undefined): void {
  activeRuntimeStatsigClient = client
}

export function getActiveRuntimeStatsigClient(): StatsigClient | undefined {
  return activeRuntimeStatsigClient
}
