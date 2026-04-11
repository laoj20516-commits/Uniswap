import type { GateEvaluation } from '@statsig/client-core'
import { type ReactNode, useEffect, useMemo } from 'react'
import {
  StatsigClient,
  StatsigProvider,
  type StatsigUser,
} from 'uniswap/src/features/gating/sdk/statsig'

/** Stable SDK key for Jest / RTL; not a real Statsig project key. */
const JEST_STATSIG_SDK_KEY = 'client-jest-bootstrap-only'

function sortedGateEntries(gateValues: Record<string, boolean>): [string, boolean][] {
  return Object.keys(gateValues)
    .sort()
    .map((name) => [name, gateValues[name] ?? false] as [string, boolean])
}

function buildBootstrapJson(user: StatsigUser, gateValues: Record<string, boolean>): string {
  const feature_gates: Record<string, GateEvaluation> = {}
  for (const [name, value] of sortedGateEntries(gateValues)) {
    feature_gates[name] = {
      name,
      value,
      rule_id: 'jest_bootstrap',
      id_type: 'userID',
      secondary_exposures: [],
    }
  }
  return JSON.stringify({
    has_updates: true,
    feature_gates,
    dynamic_configs: {},
    layer_configs: {},
    time: Date.now(),
    hash_used: 'none' as const,
    user,
  })
}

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
 * no async init spinner. Wrap subtrees that need real `useFeatureGate` / `useStatsigClient` behavior.
 *
 * For Storybook or dev servers with a running backend proxy, use {@link LocalStatsigProvider} instead.
 *
 * **`apps/web` RTL:** `test-utils/render` wraps the tree with `StatsigTestProvider` (empty gates ⇒ flags off,
 * event logging off). For logging + flush in one `describe`, use `installStatsigNock` +
 * `statsigNockExtraProxyOriginsFromEnv()` from `test-utils/statsigTestNetwork` (see
 * `test-utils/StatsigTestProvider.eventLogging.test.tsx`). Some suites still use
 * `jest.mock('uniswap/src/features/gating/hooks')` to stub specific hooks.
 *
 * On unmount, the client runs `shutdown()` so EventLogger intervals and pending flush timers are
 * cleared (cleaner Jest worker exit).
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
  const user = userProp ?? { userID: 'jest-statsig-user' }
  const gateKey = JSON.stringify(sortedGateEntries(gateValues))
  const userKey = JSON.stringify(user)
  const loggingKey = enableStatsigEventLogging ? '1' : '0'

  const client = useMemo(() => {
    const c = new StatsigClient(JEST_STATSIG_SDK_KEY, user, {
      disableLogging: !enableStatsigEventLogging,
      networkConfig: enableStatsigEventLogging
        ? {}
        : {
            preventAllNetworkTraffic: true,
          },
      environment: { tier: 'development' },
    })
    c.dataAdapter.setData(buildBootstrapJson(user, gateValues))
    c.initializeSync()
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gateKey/userKey/loggingKey serialize inputs
  }, [gateKey, userKey, loggingKey])

  useEffect(() => {
    return () => {
      void client.shutdown()
    }
  }, [client])

  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
