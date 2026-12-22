export declare const SECONDS_IN_MINUTE = 60;
export declare const MINUTES_IN_HOUR = 60;
export declare const HOURS_IN_DAY = 24;
export declare const ONE_SECOND_MS = 1000;
export declare const ONE_MINUTE_MS = 60000;
export declare const ONE_HOUR_MS = 3600000;
export declare const ONE_DAY_MS = 86400000;
export declare const MAX_REACT_QUERY_CACHE_TIME_MS = 2073600000;
/** ConnectRPC client + webpack-dev-server proxy long timeout (ExploreStats, /api/v2). Values: `connect-rpc-timeout-constants.ts` + `connect-rpc-long-timeout-ms.json` (setupProxy `require()`). */
export declare const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS: number;
/** ConnectRPC 短超时：SearchTokens、conversion proxy mutation。数值见 `connect-rpc-timeout-constants.ts`。 */
export declare const CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS: number;
export declare function isStale(lastUpdated: number | null, staleTime: number): boolean;
export declare function currentTimeInSeconds(): number;
export declare function inXMinutesUnix(x: number): number;
//# sourceMappingURL=time.d.ts.map