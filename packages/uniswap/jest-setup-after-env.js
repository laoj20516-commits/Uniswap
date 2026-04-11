import { cleanup } from '@testing-library/react-native'
import { SharedQueryClient } from './src/data/apiClients/SharedQueryClient'

/**
 * Tear down UI + TanStack Query between tests so timers / subscriptions do not keep the Jest
 * worker alive ("failed to exit gracefully" / "Jest did not exit").
 *
 * Import `cleanup` at module scope only: requiring RTL inside `afterEach` re-runs its setup hooks
 * and Jest reports "Hooks cannot be defined inside tests".
 */
async function teardownReactQueryAndUi() {
  cleanup()
  await SharedQueryClient.cancelQueries({ cancelRefetch: true })
  SharedQueryClient.clear()
}

afterEach(async () => {
  await teardownReactQueryAndUi()
})

afterAll(async () => {
  await teardownReactQueryAndUi()
})
