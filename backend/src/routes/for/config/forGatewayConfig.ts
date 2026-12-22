import { Config } from '../../../utils/config.js'

function envFlagTrue(name: string): boolean {
  const v = (process.env[name] ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

function envFlagFalse(name: string): boolean {
  const v = (process.env[name] ?? '').trim().toLowerCase()
  return v === 'false' || v === '0' || v === 'no'
}

/**
 * When true, FOR gateway paths that fail auth/unavailability use validated local stubs
 * (same bodies as FOR_*_LOCAL_STUB) so Buy/transfer UI works without a production API key.
 *
 * Default: enabled in non-production when `UNISWAP_API_KEY` is unset.
 * Override: `FOR_GATEWAY_AUTO_FALLBACK=true|false`.
 */
export function isForGatewayAutoFallbackEnabled(): boolean {
  if (envFlagTrue('FOR_GATEWAY_AUTO_FALLBACK')) {
    return true
  }
  if (envFlagFalse('FOR_GATEWAY_AUTO_FALLBACK')) {
    return false
  }
  if (process.env.NODE_ENV === 'production') {
    return false
  }
  const explicitKey = (process.env.UNISWAP_API_KEY ?? '').trim()
  if (explicitKey.length > 0) {
    return false
  }
  return true
}

/** Server-side FOR gateway API key (client header wins when present). */
export function getForGatewayApiKeyFromServer(): string {
  return (Config.apiKey ?? '').trim()
}
