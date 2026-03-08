/**
 * FOR (Fiat On-Ramp) Service Configuration
 *
 * Configuration for Fiat On-Ramp aggregator API.
 * When FOR_USE_LOCAL=true, uses local handlers with default data instead of proxying to Cloudflare Gateway.
 */

export interface ForServiceConfig {
  /** Use local implementation instead of Cloudflare Gateway proxy */
  useLocal: boolean
  /** Default country when IP detection is unavailable */
  defaultCountryCode: string
  /** Default country display name */
  defaultCountryDisplayName: string
}

export const DEFAULT_FOR_SERVICE_CONFIG: ForServiceConfig = {
  useLocal: process.env.FOR_USE_LOCAL === 'true' || process.env.NODE_ENV !== 'production',
  defaultCountryCode: process.env.FOR_DEFAULT_COUNTRY_CODE || 'US',
  defaultCountryDisplayName: process.env.FOR_DEFAULT_COUNTRY_DISPLAY_NAME || 'United States',
}

/**
 * Load FOR Service Configuration
 */
export function loadForServiceConfig(): ForServiceConfig {
  return {
    ...DEFAULT_FOR_SERVICE_CONFIG,
    useLocal: process.env.FOR_USE_LOCAL === 'true' || (process.env.FOR_USE_LOCAL !== 'false' && process.env.NODE_ENV !== 'production'),
    defaultCountryCode: process.env.FOR_DEFAULT_COUNTRY_CODE || 'US',
    defaultCountryDisplayName: process.env.FOR_DEFAULT_COUNTRY_DISPLAY_NAME || 'United States',
  }
}
