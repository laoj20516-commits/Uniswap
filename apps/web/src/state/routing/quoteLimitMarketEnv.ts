import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/**
 * Pair with backend `QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER`.
 * When enabled at build time, `limit_market_price` quotes send `LIMIT_ORDER` in configs and poll via LIMIT_ORDER path.
 */
export function isQuoteLimitMarketPriceForceLimitOrderEnabled(): boolean {
  const v = readReactAppEnvVar('REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER')
  return v === 'true' || v === '1'
}
