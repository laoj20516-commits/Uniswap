import type { StatsigClient } from '@statsig/react-bindings'

/**
 * Single module for Jest bootstrapped Statsig. `statsig.ts` (web) and `statsig.native.ts` (RN) are
 * separate Jest module instances when both are loaded; a shared store keeps `getStatsigClient()` and
 * `primeStatsigGatesForUnitTest` in sync (e.g. mobile saga tests).
 */
let statsigClientUnitTestOverride: StatsigClient | undefined

export function setStatsigClientForUnitTests(client: StatsigClient | undefined): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setStatsigClientForUnitTests is only for unit tests (NODE_ENV=test)')
  }
  statsigClientUnitTestOverride = client
}

export function getStatsigClientUnitTestOverride(): StatsigClient | undefined {
  return statsigClientUnitTestOverride
}
