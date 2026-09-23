/**
 * Quote-only subgraph timeouts and fail-fast behavior (tier C / QUOTE_USE_SUBGRAPH_FIRST).
 */
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

const DEFAULT_QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS = 2500

/** Shorter subgraph timeout for quote pool lookups (fail fast → local graphPool). */
export function getQuoteSubgraphQueryTimeoutMs(): number {
  const fromEnv = Number(process.env.QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  return DEFAULT_QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS
}

/** When warm graphPool covers both tokens, skip subgraph pool fetch on quote cold path. */
export function shouldSkipSubgraphWhenGraphPoolWarm(): boolean {
  return parseServiceEnvBool('QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM', true)
}
