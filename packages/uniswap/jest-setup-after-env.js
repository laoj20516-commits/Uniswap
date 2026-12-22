const { act, cleanup } = require('@testing-library/react-native')
const { SharedQueryClient } = require('./src/data/apiClients/SharedQueryClient')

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
async function flushReactQueryDrain() {
  await act(async () => {
    await Promise.resolve()
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
  })

  let spins = 0
  while (SharedQueryClient.isFetching() && spins < 80) {
    spins += 1
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve))
    })
  }

  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve))
  })
}

async function teardownReactQueryAndUi() {
  await SharedQueryClient.cancelQueries({ cancelRefetch: true })
  await flushReactQueryDrain()
  cleanup()
  SharedQueryClient.clear()
  await flushReactQueryDrain()
}

afterEach(async () => {
  await teardownReactQueryAndUi()
})

afterAll(async () => {
  await teardownReactQueryAndUi()
})
