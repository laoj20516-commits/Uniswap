import '@testing-library/jest-dom'

import { cleanup } from '@testing-library/react'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

/**
 * Tear down UI + TanStack Query between tests so:
 * - Query `scheduleGc` does not leave long `setTimeout` handles (`--detectOpenHandles`).
 * - Apollo / async updates do not warn after unmount (`act`).
 *
 * Mirrors `packages/uniswap/jest-setup-after-env.js` (RTL web vs native cleanup only).
 *
 * Import `cleanup` at module scope only: requiring RTL inside `afterEach` re-runs setup hooks
 * and Jest reports "Hooks cannot be defined inside tests".
 */
async function teardownReactQueryAndUi() {
  cleanup()
  SharedQueryClient.getMutationCache().clear()
  await SharedQueryClient.cancelQueries({ cancelRefetch: true })
  SharedQueryClient.clear()
}

afterEach(async () => {
  await teardownReactQueryAndUi()
})

afterAll(async () => {
  await teardownReactQueryAndUi()
})
