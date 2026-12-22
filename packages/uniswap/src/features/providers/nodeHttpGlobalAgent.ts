/**
 * Platform stub — real implementations: {@link ./nodeHttpGlobalAgent.web.ts},
 * {@link ./nodeHttpGlobalAgent.native.ts}, Node/Jest: {@link ./nodeHttpGlobalAgent.node.ts}.
 */
export function disableNodeHttpGlobalAgentKeepAlive(): void {
  // no-op fallback when no platform extension is selected
}

export function isNodeHttpGlobalAgentKeepAliveDisabled(): boolean {
  return true
}
