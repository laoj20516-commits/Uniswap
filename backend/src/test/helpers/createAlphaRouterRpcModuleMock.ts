/**
 * Shared Jest mock for `utils/rpc.js` when AlphaRouter tests inject stub providers.
 *
 * Must spread the real module so production teardown exports stay callable:
 * `destroyHttpKeepAliveAgents`, `destroyAllRpcProviders`, `destroyRpcProvidersForChain`, …
 * Incomplete hand-written mocks caused `destroyHttpKeepAliveAgents is not a function`
 * in `shutdownAlphaRouterBackgroundWork` (Jest beforeEach/afterEach teardown).
 *
 * Use inside `jest.mock('../../utils/rpc.js', () => createAlphaRouterRpcModuleMock())`.
 */
export function createAlphaRouterRpcModuleMock(): Record<string, unknown> {
  // Relative to this helper (src/test/helpers) → src/utils/rpc.js
  const actual = jest.requireActual('../../utils/rpc.js') as Record<string, unknown>
  return {
    ...actual,
    getRpcProviderByChainId: () => ({}),
    getRpcProviderByChainIdForQuote: () => ({}),
    ensureQuoteRpcProvider: async () => ({}),
  }
}
