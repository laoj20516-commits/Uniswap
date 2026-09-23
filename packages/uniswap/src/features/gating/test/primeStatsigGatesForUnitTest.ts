import {
  createJestBootstrappedStatsigClient,
  resetBootstrappedStatsigClients,
  shutdownJestBootstrappedStatsigClientForConfig,
} from 'uniswap/src/features/gating/sdk/createBootstrappedStatsigClient'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import { setStatsigClientForUnitTests } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'
import type { StatsigBootstrapExperimentValues } from 'uniswap/src/features/gating/statsigBootstrapJson'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

let activeClient: ReturnType<typeof createJestBootstrappedStatsigClient> | undefined
let activePrimeConfig:
  | {
      user: StatsigUser
      gateValues: Record<string, boolean>
      experimentValues: StatsigBootstrapExperimentValues
    }
  | undefined

export type PrimeStatsigGatesOptions = {
  user?: StatsigUser
  /** Bootstrap `dynamic_configs` for production `getExperimentValue` (no hooks mock). */
  experimentValues?: StatsigBootstrapExperimentValues
}

/**
 * Non-React unit tests (e.g. sagas) that call `getFeatureFlag` / `getStatsigClient` can use the same
 * in-memory bootstrap strategy as {@link StatsigTestProvider} — real module path, no `jest.mock` of hooks.
 */
export function primeStatsigGatesForUnitTest(
  gateValues: Record<string, boolean>,
  userOrOptions: StatsigUser | PrimeStatsigGatesOptions = {},
): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('primeStatsigGatesForUnitTest is only for unit tests (NODE_ENV=test)')
  }

  const options: PrimeStatsigGatesOptions =
    userOrOptions && typeof userOrOptions === 'object' && 'userID' in userOrOptions
      ? { user: userOrOptions as StatsigUser }
      : (userOrOptions as PrimeStatsigGatesOptions)

  const user = options.user ?? { userID: getOrCreatePersistedAnonymousUserId() }
  const experimentValues = options.experimentValues ?? {}

  if (activePrimeConfig) {
    shutdownJestBootstrappedStatsigClientForConfig(
      activePrimeConfig.user,
      activePrimeConfig.gateValues,
      false,
      activePrimeConfig.experimentValues,
    ).catch(() => {})
  }

  activeClient = createJestBootstrappedStatsigClient(user, gateValues, {
    enableStatsigEventLogging: false,
    experimentValues,
  })
  activePrimeConfig = { user, gateValues, experimentValues }
  setStatsigClientForUnitTests(activeClient)
}

export async function resetStatsigUnitTestClient(): Promise<void> {
  if (!isUnitTestRuntime()) {
    return
  }
  activeClient = undefined
  activePrimeConfig = undefined
  setStatsigClientForUnitTests(undefined)
  await resetBootstrappedStatsigClients()
}
