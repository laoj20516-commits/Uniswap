/**
 * Routing rules mirrored from `functions/utils/proxyToBackend.ts` +
 * `src/shared-cloud/cloudFunctionApiPrefixes.ts`.
 * Production Pages: browser uses same-origin relative `/api/trading`, `_middleware` forwards to Node backend.
 *
 * Prefix list must stay identical to `cloudFunctionApiPrefixes.json` (Pages function surface).
 */

import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
const prefixesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/shared-cloud')
/** @type {{ prefixes: string[] }} */
const cloudFunctionApiPrefixesJson = require(path.join(prefixesDir, 'cloudFunctionApiPrefixes.json'))

/** @type {readonly string[]} */
const CLOUD_FUNCTION_API_PREFIXES = cloudFunctionApiPrefixesJson.prefixes

/** @param {string} pathname */
export function isCloudFunctionApiPathname(pathname) {
  return CLOUD_FUNCTION_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

/**
 * Same-origin backend routes proxied when the SPA is served from Pages (static + functions).
 * @param {string} pathname
 */
export function shouldProxyPathnameToBackend(pathname) {
  if (isCloudFunctionApiPathname(pathname)) {
    return false
  }
  if (pathname.startsWith('/v1/') || pathname.startsWith('/v2/')) {
    return true
  }
  if (pathname.startsWith('/web/')) {
    return true
  }
  return pathname.startsWith('/api/')
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function resolveBackendOrigin(env = process.env) {
  const fromEnv =
    env.BACKEND_ORIGIN?.trim() ||
    env.REACT_APP_BACKEND_BASE_URL?.trim() ||
    env.BACKEND_BASE_URL?.trim() ||
    'http://127.0.0.1:4000'
  return fromEnv.replace(/\/+$/, '')
}
