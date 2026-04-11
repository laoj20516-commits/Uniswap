import { cleanup } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

/**
 * Mobile: avoid `await SharedQueryClient.cancelQueries()` from wallet teardown — it can hang Jest
 * (60s hook timeout) while still clearing client state for the next test.
 */
function teardownUiAndQueryClient() {
  cleanup()
  SharedQueryClient.clear()
}

afterEach(() => {
  teardownUiAndQueryClient()
})

afterAll(() => {
  teardownUiAndQueryClient()
})
