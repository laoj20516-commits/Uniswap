import { createJestBootstrappedStatsigClient } from 'uniswap/src/features/gating/sdk/createJestBootstrappedStatsigClient'
import { setStatsigClientForUnitTests } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

let activeClient: ReturnType<typeof createJestBootstrappedStatsigClient> | undefined

/**
 * Non-React unit tests (e.g. sagas) that call `getFeatureFlag` / `getStatsigClient` can use the same
 * in-memory bootstrap strategy as {@link StatsigTestProvider} — real module path, no `jest.mock` of hooks.
 */
export function primeStatsigGatesForUnitTest(
  gateValues: Record<string, boolean>,
  user: StatsigUser = { userID: getOrCreatePersistedAnonymousUserId() },
): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('primeStatsigGatesForUnitTest is only for unit tests (NODE_ENV=test)')
  }
  activeClient?.shutdown()?.catch(() => {})
  activeClient = createJestBootstrappedStatsigClient(user, gateValues, { enableStatsigEventLogging: false })
  setStatsigClientForUnitTests(activeClient)
}

export function resetStatsigUnitTestClient(): void {
  if (process.env.NODE_ENV !== 'test') {
    return
  }
  activeClient?.shutdown()?.catch(() => {})
  activeClient = undefined
  setStatsigClientForUnitTests(undefined)
}
