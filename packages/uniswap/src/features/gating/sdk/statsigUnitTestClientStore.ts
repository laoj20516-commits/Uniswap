import type { StatsigClient } from '@statsig/react-bindings'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

/**
 * Single module for Jest bootstrapped Statsig. `statsig.ts` (web) and `statsig.native.ts` (RN) are
 * separate Jest module instances when both are loaded; a shared store keeps `getStatsigClient()` and
 * `primeStatsigGatesForUnitTest` in sync (e.g. mobile saga tests).
 */
let statsigClientUnitTestOverride: StatsigClient | undefined

export function setStatsigClientForUnitTests(client: StatsigClient | undefined): void {
  if (!isUnitTestRuntime()) {
    throw new Error('setStatsigClientForUnitTests is only for unit tests (Jest/Vitest)')
  }
  statsigClientUnitTestOverride = client
}

export function getStatsigClientUnitTestOverride(): StatsigClient | undefined {
  return statsigClientUnitTestOverride
}
