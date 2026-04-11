/**
 * ConnectRPC timeout values for TS/bundlers (no JSON ESM under NodeNext).
 * Must stay in sync with:
 * - `connect-rpc-long-timeout-ms.json` (required by `apps/web/src/setupProxy.js` via `require()`)
 * - `connect-rpc-short-timeout-ms.json`
 */
export const connectRpcLongTimeout = { milliseconds: 300000 };
export const connectRpcShortTimeout = { milliseconds: 30000 };
//# sourceMappingURL=connect-rpc-timeout-constants.js.map