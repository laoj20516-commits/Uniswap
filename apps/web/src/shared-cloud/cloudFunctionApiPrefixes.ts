/**
 * Path prefixes served by Cloudflare Pages functions (not Node proxy / SPA).
 * Kept free of `uniswap` / RN so Pages Function entrypoints can typecheck against
 * `@cloudflare/workers-types` only (Fetch `Response.body` / `BodyInit`).
 *
 * Single source: `cloudFunctionApiPrefixes.json` (TS helpers + Playwright proxy rules).
 */

import cloudFunctionApiPrefixesJson from 'shared-cloud/cloudFunctionApiPrefixes.json'

/** Image OG / media root — also listed in `cloudFunctionApiPrefixes.json` prefixes. */
export const CLOUD_API_IMAGE_ROOT = cloudFunctionApiPrefixesJson.imageRoot

const CLOUD_FUNCTION_API_PREFIXES: readonly string[] = cloudFunctionApiPrefixesJson.prefixes

export function isCloudFunctionApiPathname(pathname: string): boolean {
  return CLOUD_FUNCTION_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}
