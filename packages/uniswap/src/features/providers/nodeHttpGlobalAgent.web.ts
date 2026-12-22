/**
 * Browser: ethers uses XHR/fetch, not Node `http.globalAgent`. No undici / http / https imports
 * (webpack must not resolve those Node builtins).
 */
export function disableNodeHttpGlobalAgentKeepAlive(): void {
  // no-op
}

export function isNodeHttpGlobalAgentKeepAliveDisabled(): boolean {
  return true
}
