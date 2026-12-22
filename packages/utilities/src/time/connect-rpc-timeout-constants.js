/**
 * Runtime JS fallback for environments that execute source files directly
 * (e.g. Cypress webpack preprocessor resolving `./connect-rpc-timeout-constants.js`).
 * Keep values aligned with:
 * - connect-rpc-timeout-constants.ts
 * - connect-rpc-long-timeout-ms.json
 * - connect-rpc-short-timeout-ms.json
 */
export const connectRpcLongTimeout = { milliseconds: 300000 }
export const connectRpcShortTimeout = { milliseconds: 30000 }
