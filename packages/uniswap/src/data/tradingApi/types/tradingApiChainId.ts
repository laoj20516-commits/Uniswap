/* eslint-disable @typescript-eslint/naming-convention -- Trading API `ChainId` members mirror OpenAPI codegen (`_<chainId>`). */

/**
 * Canonical `ChainId` for this monorepo: OpenAPI `api.schema.json` / `api.json` values plus fork-only chains.
 *
 * `__generated__/models/ChainId.ts` is rewritten to re-export this enum
 * (`modifyTradingApiTypes.logic.ts` via `scripts/run-add-local-types.cjs`), same pattern as route hop models.
 *
 * When upstream Trading API adds a chain, update `api.schema.json` and trim the fork block here if redundant.
 */
export enum ChainId {
  _1 = 1,
  _10 = 10,
  _56 = 56,
  _130 = 130,
  _137 = 137,
  _324 = 324,
  _480 = 480,
  _1868 = 1868,
  _8453 = 8453,
  /** Solana mainnet (fork extension; backend RPC / swappable tokens). */
  _101 = 101,
  _10143 = 10143,
  _42161 = 42161,
  _42220 = 42220,
  _43114 = 43114,
  _81457 = 81457,
  _7777777 = 7777777,
  _1301 = 1301,
  _84532 = 84532,
  _11155111 = 11155111,
  _143 = 143,
  _196 = 196,
  // Fork extensions (also in api.schema.json until official OpenAPI ships them)
  _59144 = 59144,
  _4326 = 4326,
  _4217 = 4217,
}
