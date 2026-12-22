/** CloudWatch / Prometheus metric name segments for FOR API (aligned with routing-api RPC_* pattern). */

export const FOR_CLOUDWATCH_NAMESPACE = 'Uniswap'
export const FOR_CLOUDWATCH_SERVICE_DIMENSION = 'BackendFOR'

export const FOR_TRACKED_PATHS = [
  'Quote',
  'TransferServiceProviders',
  'WidgetUrl',
  'TransferWidgetUrl',
  'Transaction',
  'OffRampWidgetUrl',
  'OffRampTransferDetails',
  'GetCountry',
  'SupportedCountries',
  'SupportedTokens',
  'SupportedFiatCurrencies',
] as const

export type ForTrackedPathName = (typeof FOR_TRACKED_PATHS)[number]

export type ForMetricOutcome =
  | 'SUCCESS'
  | 'FAILURE'
  | 'LOCAL_STUB'
  | 'GATEWAY_FALLBACK'
  | 'VALIDATION_FAILED'

export function buildForRequestMetricName(pathName: string, outcome: ForMetricOutcome): string {
  const safePath = pathName.replace(/[^A-Za-z0-9]/g, '_')
  return `FOR_${safePath}_${outcome}`
}
