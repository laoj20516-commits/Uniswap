/**
 * ConnectRPC integration test budgets — same source as apps/web Playwright + Connect client
 * (`utilities/src/time/time.ts`, `e2eTimeouts.ts`). Tests assert responses finish within these
 * ceilings; Jest timeouts are not extended beyond frontend proxy budgets.
 */
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS,
  GRAPHQL_META_WEB_TIMEOUT_MS,
} from 'utilities/src/time/time.js'

/** Supertest / Jest ceiling for ExploreStats, ProtocolStats, TokenRankings, Pools (long ConnectRPC). */
export const CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS = CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS

/** SearchTokens and other short ConnectRPC unary calls. */
export const CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** Unregistered /v2 proxy probe — short failure path (meta-web tier). */
export const CONNECT_RPC_REAL_INTEGRATION_PROXY_ERROR_CEILING_MS = GRAPHQL_META_WEB_TIMEOUT_MS

/**
 * Local ExploreStats with small poolLimit/tokenLimit must stay within search-tier UX
 * (Explore table cold load uses {@link CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS} in E2E).
 */
export const CONNECT_RPC_EXPLORE_STATS_LOCAL_SLA_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** ALL_NETWORKS with EXPLORE_STATS_ALL_NETWORKS_SKIP_HEAVY — 2× search (embedded wallet modal shell pattern). */
export const CONNECT_RPC_EXPLORE_STATS_ALL_NETWORKS_SLA_MS =
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 2

/** Jest file timeout: long ceiling + module setup buffer (not a product latency extension). */
export const CONNECT_RPC_REAL_INTEGRATION_JEST_TIMEOUT_MS =
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS + CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS
