const { act, cleanup } = require('@testing-library/react-native')
const {
  flushTanStackQueryNotifyManager,
  installActWrappedRequestAnimationFrame,
  installTanStackQueryNotifyManagerAct,
} = require('../../config/jest-presets/jest/tanstack-query-notify-manager-act.cjs')
const { SharedQueryClient } = require('./src/data/apiClients/SharedQueryClient')
const {
  resetStatsigUnitTestClient,
} = require('./src/features/gating/test/primeStatsigGatesForUnitTest')
const { resetTestApolloClients } = require('./src/test/mocks/gql/provider')
const {
  disableNodeHttpGlobalAgentKeepAlive,
} = require('./src/features/providers/nodeHttpGlobalAgent.node')

// Wire once per worker — TanStack `notifyManager` otherwise schedules `setTimeout` batches outside RTL `act`.
installTanStackQueryNotifyManagerAct(act)
installActWrappedRequestAnimationFrame(act)

// Once per worker: Node-only keep-alive disable (`*.node.ts` — never pulled into webpack/metro).
// Do not Agent.destroy() / undici.close() in afterEach — destroyed globals must not be reused.
disableNodeHttpGlobalAgentKeepAlive()

/**
 * Tear down UI + TanStack Query between tests so timers / subscriptions do not keep the Jest
 * worker alive ("failed to exit gracefully" / "Jest did not exit").
 *
 * Order matters: cancel in-flight queries **before** RTL `cleanup()` so observers do not schedule
 * post-unmount updates (avoids `act` warnings + viem dynamic imports after environment teardown).
 *
 * Import RTL at module scope only: requiring RTL inside `afterEach` re-runs its setup hooks
 * and Jest reports "Hooks cannot be defined inside tests".
 */
/** Brief in-`act` drain before unmount; bounded so global `afterEach` never hits Jest's 15s hook timeout. */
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
  await resetTestApolloClients()
}

afterEach(async () => {
  // Suites that call `jest.useFakeTimers()` without restoring break RTL `waitFor` + Apollo settle in later files.
  jest.useRealTimers()
  await teardownReactQueryAndUi()
})

afterAll(async () => {
  await teardownReactQueryAndUi()
})
