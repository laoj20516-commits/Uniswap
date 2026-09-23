/**
 * Production Uniswap signed-query encoding (REST Unitags / AuthData GETs).
 *
 * Contract (must stay byte-identical with historical `packages/uniswap/src/data/utils.ts`):
 * - Sort keys with `localeCompare`
 * - Encode each pair with `encodeURIComponent(key)=encodeURIComponent(value)`
 * - `value` is `string | number | boolean` (JS `encodeURIComponent` ToString coercion)
 *
 * Used by `createSignedRequestParams` — gateway verifies EIP-191 over this exact string.
 */
export type ObjectToQueryStringValue = string | number | boolean

export function objectToQueryString(obj: Record<string, ObjectToQueryStringValue>): string {
  return Object.entries(obj)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}
