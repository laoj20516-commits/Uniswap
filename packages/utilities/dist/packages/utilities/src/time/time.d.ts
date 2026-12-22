export declare const SECONDS_IN_MINUTE = 60;
export declare const MINUTES_IN_HOUR = 60;
export declare const HOURS_IN_DAY = 24;
export declare const ONE_SECOND_MS = 1000;
export declare const ONE_MINUTE_MS = 60000;
export declare const ONE_HOUR_MS = 3600000;
export declare const ONE_DAY_MS = 86400000;
export declare const MAX_REACT_QUERY_CACHE_TIME_MS = 2073600000;
/**
 * Default React Query `gcTime` for long-lived client caches (unitags, trading API prefetch, …).
 * Zero under Jest so inactive queries do not schedule multi-day `setTimeout` GC handles
 * (`packages/uniswap/jest-setup-after-env.js`, `SharedQueryClient` default `gcTime`).
 */
export declare const REACT_QUERY_GC_TIME_MS: number;
/**
 * "Never GC" client caches (ConnectREST fixtures / explore). Production: `Infinity`.
 * Under Jest: `0` so inactive queries do not retain cache forever across suite teardown
 * (same lifecycle contract as {@link REACT_QUERY_GC_TIME_MS} / {@link reactQueryGcTimeMs}).
 */
export declare const REACT_QUERY_GC_TIME_FOREVER_MS: number;
/** Production `durationMs`; `0` under Jest — same lifecycle contract as {@link REACT_QUERY_GC_TIME_MS}. */
export declare function reactQueryGcTimeMs(durationMs: number): number;
/** ConnectRPC client + webpack-dev-server proxy long timeout (ExploreStats, /api/v2). Values: `connect-rpc-timeout-constants.ts` + `connect-rpc-long-timeout-ms.json` (setupProxy `require()`). */
export declare const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS: number;
/** ConnectRPC 短超时：SearchTokens、conversion proxy mutation。数值见 `connect-rpc-timeout-constants.ts`。 */
export declare const CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS: number;
/**
 * Backend GraphQL budgets (defaults in `backend/src/config/graphql.ts` and gateway services).
 * E2E assertion timeouts compose from these — not ad-hoc literals.
 */
export declare const GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS: number;
/** `upstreamTokenPriceGateway` per-request default (`timeoutMs = 18_000`). */
export declare const GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS = 18000;
/** TokenMarket upstream gateway (TokenPrice history) — same tier as spot price upstream. */
export declare const GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS = 18000;
/** Interactive GraphQL resolver budget (token rows, pricePercentChange); matches backend `SLOW_HTTP_WARNING_THRESHOLD_MS` default. */
export declare const GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS = 5000;
/** `upstreamTokenPriceGateway` `UPSTREAM_MAX_RETRIES` default (initial attempt + retries). */
export declare const GRAPHQL_TOKEN_PRICE_UPSTREAM_MAX_RETRIES = 2;
/** `metaWebDataService` `META_WEB_GRAPHQL_TIMEOUT_MS` default. */
export declare const GRAPHQL_META_WEB_TIMEOUT_MS = 5000;
/** `embeddedWalletConnectProxyService` upstream `AbortSignal.timeout` (ms). */
export declare const EMBEDDED_WALLET_CONNECT_PROXY_TIMEOUT_MS = 120000;
/** Playwright webServer Anvil probe default (`resolvePlaywrightWebServerAnvilTimeoutMs`). */
export declare const PLAYWRIGHT_WEBSERVER_ANVIL_TIMEOUT_MS = 120000;
export declare function isStale(lastUpdated: number | null, staleTime: number): boolean;
export declare function currentTimeInSeconds(): number;
export declare function inXMinutesUnix(x: number): number;
//# sourceMappingURL=time.d.ts.map