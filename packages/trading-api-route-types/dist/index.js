/**
 * Single source of truth for classic quote route hops (tokens + V2/V3 + V4) and URA routing config.
 *
 * `packages/uniswap` OpenAPI models for route hops are post-processed to re-export from here
 * (`modifyTradingApiTypes.logic.ts` via `run-add-local-types.cjs`). `packages/routing-api` `schema.ts` re-exports the same types.
 *
 * **V4:** `FlatV4PoolInRoute` is the wire shape (Routing API / OpenAPI / `parseV4PoolApi` / backend `ClassicQuoteData`).
 * `QuoteServiceV4PoolInRoute` is retained for legacy docs only; prefer flat hops everywhere.
 *
 * **Routing config / slippage:** `RoutingConfig`, `buildUnifiedQuoteServiceRequest`, and
 * `resolveTradingApiQuoteSlippage` centralize POST /v1/quote → quoteService mapping.
 */
export * from './routingConfig.js';
export * from './slippage.js';
export * from './unifiedQuoteRequest.js';
export { formatTokenInRouteDecimals, parseTokenInRouteDecimals, } from './tokenInRouteDecimals.js';
/**
 * Derives canonical v4 PoolKey and `zeroForOne` for on-chain encoding from a flat hop.
 * `currency0` is the lexicographically smaller address of the hop's `tokenIn` / `tokenOut` pair.
 */
export function flatV4ToPoolKeyAndDirection(hop) {
    const inAddr = hop.tokenIn.address;
    const outAddr = hop.tokenOut.address;
    const a = inAddr.toLowerCase();
    const b = outAddr.toLowerCase();
    const currency0 = a < b ? inAddr : outAddr;
    const currency1 = a < b ? outAddr : inAddr;
    const poolKey = {
        currency0,
        currency1,
        fee: parseInt(String(hop.fee), 10),
        tickSpacing: parseInt(String(hop.tickSpacing), 10),
        hooks: hop.hooks,
    };
    const zeroForOne = hop.tokenIn.address.toLowerCase() === poolKey.currency0.toLowerCase();
    return { poolKey, zeroForOne };
}
