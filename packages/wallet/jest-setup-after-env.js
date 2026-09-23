const { act, cleanup } = require('@testing-library/react-native')
const {
  flushTanStackQueryNotifyManager,
  installActWrappedRequestAnimationFrame,
  installTanStackQueryNotifyManagerAct,
} = require('../../config/jest-presets/jest/tanstack-query-notify-manager-act.cjs')
const { SharedQueryClient } = require('uniswap/src/data/apiClients/SharedQueryClient')
const {
  resetStatsigUnitTestClient,
} = require('uniswap/src/features/gating/test/primeStatsigGatesForUnitTest')
const { resetTestApolloClients } = require('uniswap/src/test/mocks/gql/provider')
const { walletContextValue } = require('./src/features/wallet/context')

// Wire once per worker — TanStack `notifyManager` otherwise schedules `setTimeout` batches outside RTL `act`.
installTanStackQueryNotifyManagerAct(act)
installActWrappedRequestAnimationFrame(act)

/**
 * Tear down UI + TanStack Query + Statsig + Apollo between tests so timers / subscriptions do not
 * keep the Jest worker alive ("Jest did not exit" / open handles). Aligns with
 * `packages/uniswap/jest-setup-after-env.js` production-lifecycle teardown order.
 *
 * Import RTL at module scope only: requiring RTL inside `afterEach` re-runs its setup hooks
 * and Jest reports "Hooks cannot be defined inside tests".
 */
async function flushReactQueryDrain(maxSpins = 16) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((resolve) => setImmediate(resolve))
  })

  let spins = 0
  while (SharedQueryClient.isFetching() && spins < maxSpins) {
    spins += 1
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve))
    })
  }
}

async function teardownReactQueryAndUi() {
  SharedQueryClient.getMutationCache().clear()
  await SharedQueryClient.cancelQueries({ cancelRefetch: true })
  // Shutdown Statsig while the RTL tree (StatsigTestProvider) is still mounted so client events
  // settle inside `act` — same lifecycle order as apps/web provider flush before unmount.
  await act(async () => {
    await resetStatsigUnitTestClient()
  })
  await flushReactQueryDrain()
  await flushTanStackQueryNotifyManager(act)
  cleanup()
  SharedQueryClient.clear()
  walletContextValue.providers.clearAllProviders()
  await resetTestApolloClients()
  // Drop keep-alive sockets from any accidental RPC/HTTP during the suite (Node process-level agents).
  try {
    require('http').globalAgent.destroy()
  } catch {
    // ignore
  }
  try {
    require('https').globalAgent.destroy()
  } catch {
    // ignore
  }
}

afterEach(async () => {
  // Suites that call `jest.useFakeTimers()` without restoring break RTL `waitFor` + Apollo settle in later files.
  jest.useRealTimers()
  await teardownReactQueryAndUi()
})

afterAll(async () => {
  await teardownReactQueryAndUi()
})
