/**
 * React Native: no Node `http.globalAgent` / undici. Jest workers load the Node implementation
 * via `jest-setup-after-env.js` → `nodeHttpGlobalAgent.node` (not this file's import graph).
 */
export function disableNodeHttpGlobalAgentKeepAlive(): void {
  // no-op — RN runtime; Jest installs keep-alive disable from `*.node.ts` in setup.
}

export function isNodeHttpGlobalAgentKeepAliveDisabled(): boolean {
  return true
}
