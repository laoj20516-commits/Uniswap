import { cleanup } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

/**
 * Wallet tests use the shared Uniswap `SharedQueryClient` via mocks; clear it like `packages/uniswap`
 * so query GC timers and mounted trees do not hold Jest open.
 *
 * Import `cleanup` at module scope only: requiring `@testing-library/react-native` inside `afterEach`
 * re-runs its setup and registers nested hooks → "Hooks cannot be defined inside tests".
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
