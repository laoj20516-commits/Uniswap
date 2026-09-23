import { readReactAppEnvVar } from 'utilities/src/environment/env'

/**
 * When true, API `/web/token-logos/…` and `/web/token-icons.s3.amazonaws.com/…` paths stay primary
 * (requires a populated `apps/web/public/web` mirror). When false/unset in production, prefer Uniswap
 * assets HTTPS first to avoid 404/403/504 on sparse local mirrors.
 *
 * Development defaults to **true** when unset so `apps/web/public/web` is used without extra env wiring.
 */
export function isLocalTokenLogosPreferred(): boolean {
  const v = readReactAppEnvVar('REACT_APP_USE_LOCAL_TOKEN_LOGOS')
  if (v === 'false' || v === '0') {
    return false
  }
  if (v === 'true' || v === '1') {
    return true
  }
  return process.env.NODE_ENV === 'development'
}
