import { type ReactNode, useMemo } from 'react'
import { createJestBootstrappedStatsigClient } from 'uniswap/src/features/gating/sdk/createJestBootstrappedStatsigClient'
import {
  StatsigProvider,
  type StatsigUser,
} from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

export type StatsigTestProviderProps = {
  children: ReactNode
  /**
   * Full Statsig gate names (e.g. from `getFeatureFlagName(flag, FeatureFlagClient.Web)`).
   * Gates not listed evaluate like a closed gate unless your component uses different defaults.
   */
  gateValues?: Record<string, boolean>
  user?: StatsigUser
  /**
   * When `false` (default): `disableLogging: true` and no Statsig HTTP — stable unit tests (default `render()` tree).
   * When `true`: the real event pipeline runs; you **must** stub Statsig HTTP in the same `describe`:
   * `installStatsigFetchStub()` and/or `installStatsigNock` / `installStatsigProxyNock` from
   * `apps/web/src/test-utils/statsigTestNetwork.ts` (nock covers `/v1/statsig-proxy` like `setupProxy` → backend
   * `statsig.ts`, plus cloud hosts), or flushes will fail under `disableNetConnect()`.
   */
  enableStatsigEventLogging?: boolean
}

/**
 * **Jest / RTL only:** synchronous Statsig client bootstrapped from in-memory JSON — no network,
 * no async init spinner. Uses {@link ./sdk/createJestBootstrappedStatsigClient} + {@link ./sdk/statsigJestReactBindings};
 * default `userID` uses `getOrCreatePersistedAnonymousUserId` from `utilities/src/statsig` (same idea as production `StatsigProviderWrapper`).
 *
 * For Storybook or dev servers with a running backend proxy, use {@link LocalStatsigProvider} instead.
 *
 * **`apps/web` RTL:** `test-utils/render` wraps the tree with `StatsigTestProvider` (empty gates ⇒ flags off,
 * event logging off). For logging + flush in one `describe`, use `installStatsigNock` +
 * `statsigNockExtraProxyOriginsFromEnv()` from `test-utils/statsigTestNetwork` (see
 * `test-utils/StatsigTestProvider.eventLogging.test.tsx`). Some suites still use
 * `jest.mock('uniswap/src/features/gating/hooks')` to stub specific hooks.
 *
 * Clients are cached by derived SDK key (production uses one {@link StatsigClient.instance} per key).
 * Teardown runs via {@link ./test/primeStatsigGatesForUnitTest.resetStatsigUnitTestClient} in Jest
 * `afterEach`, not on every provider unmount.
 *
 * @example
 * ```tsx
 * import { getFeatureFlagName } from 'uniswap/src/features/gating/flags'
 * import { FeatureFlags, FeatureFlagClient } from 'uniswap/src/features/gating/flags'
 *
 * render(
 *   <StatsigTestProvider gateValues={{ [getFeatureFlagName(FeatureFlags.Foo, FeatureFlagClient.Web)]: true }}>
 *     <MyComponent />
 *   </StatsigTestProvider>,
 * )
 * ```
 */
export function StatsigTestProvider({
  children,
  gateValues = {},
  user: userProp,
  enableStatsigEventLogging = false,
}: StatsigTestProviderProps): ReactNode {
  const user = userProp ?? { userID: getOrCreatePersistedAnonymousUserId() }
  const gateKey = JSON.stringify(
    Object.keys(gateValues)
      .sort()
      .map((name) => [name, gateValues[name] ?? false]),
  )
  const userKey = JSON.stringify(user)
  const loggingKey = enableStatsigEventLogging ? '1' : '0'

  const client = useMemo(
    () =>
      createJestBootstrappedStatsigClient(user, gateValues, {
        enableStatsigEventLogging,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gateKey/userKey/loggingKey serialize inputs
    [gateKey, userKey, loggingKey],
  )

  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
