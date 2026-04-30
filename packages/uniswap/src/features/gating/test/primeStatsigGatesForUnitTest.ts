import { setStatsigClientForUnitTests } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'
import { StatsigClient, type StatsigUser } from 'uniswap/src/features/gating/sdk/statsig'
import { buildStatsigBootstrapJson, JEST_STATSIG_SDK_KEY } from 'uniswap/src/features/gating/statsigBootstrapJson'

/** Same instance type `setStatsigClientForUnitTests` accepts (from `sdk/statsig` typings). */
type StatsigClientForUnitTests = InstanceType<typeof StatsigClient>

/**
 * Prefer RN bindings when present (Expo / mobile Jest). Some Jest graphs resolve
 * `uniswap/.../sdk/statsig` re-exports such that `StatsigClient` is not a usable constructor — the
 * underlying package always exposes a real class.
 */
function loadBootstrapStatsigClientConstructor(): typeof StatsigClient {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- runtime pick RN vs web bindings
    const rn = require('@statsig/react-native-bindings') as typeof import('@statsig/react-native-bindings')
    if (typeof rn.StatsigClient === 'function') {
      // RN and web clients share the bootstrap API used here; typings differ by entry.
      return rn.StatsigClient as typeof StatsigClient
    }
  } catch {
    /* not installed / not RN test env */
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const web = require('@statsig/react-bindings') as typeof import('@statsig/react-bindings')
  return web.StatsigClient
}

let activeClient: StatsigClientForUnitTests | undefined

/**
 * Non-React unit tests (e.g. sagas) that call `getFeatureFlag` / `getStatsigClient` can use the same
 * in-memory bootstrap strategy as {@link StatsigTestProvider} — real module path, no `jest.mock` of hooks.
 */
export function primeStatsigGatesForUnitTest(
  gateValues: Record<string, boolean>,
  user: StatsigUser = { userID: 'jest-statsig-user' },
): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('primeStatsigGatesForUnitTest is only for unit tests (NODE_ENV=test)')
  }
  void activeClient?.shutdown()
  const StatsigCtor = loadBootstrapStatsigClientConstructor()
  activeClient = new StatsigCtor(JEST_STATSIG_SDK_KEY, user, {
    disableLogging: true,
    networkConfig: { preventAllNetworkTraffic: true },
    environment: { tier: 'development' },
  })
  activeClient.dataAdapter.setData(buildStatsigBootstrapJson(user, gateValues))
  activeClient.initializeSync()
  setStatsigClientForUnitTests(activeClient)
}

export function resetStatsigUnitTestClient(): void {
  if (process.env.NODE_ENV !== 'test') {
    return
  }
  void activeClient?.shutdown()
  activeClient = undefined
  setStatsigClientForUnitTests(undefined)
}
