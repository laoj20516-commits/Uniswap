import { uniswapUrls } from 'uniswap/src/constants/urls'

/**
 * FOR gateway POST path **segments** (no leading `/`).
 * Must match `FOR_API_CONTRACT.md` route names and `fetchBaseQuery` `url` fields in `fiatOnRampAggregatorApi`.
 */
export const FOR_GATEWAY_POST_SEGMENT = {
  SupportedCountries: 'SupportedCountries',
  GetCountry: 'GetCountry',
  Quote: 'Quote',
  TransferServiceProviders: 'TransferServiceProviders',
  SupportedTokens: 'SupportedTokens',
  SupportedFiatCurrencies: 'SupportedFiatCurrencies',
  WidgetUrl: 'WidgetUrl',
  TransferWidgetUrl: 'TransferWidgetUrl',
  Transaction: 'Transaction',
  OffRampWidgetUrl: 'OffRampWidgetUrl',
  OffRampTransferDetails: 'OffRampTransferDetails',
} as const

export type ForGatewayPostSegment = (typeof FOR_GATEWAY_POST_SEGMENT)[keyof typeof FOR_GATEWAY_POST_SEGMENT]

/** RTK endpoint `url` value: `/${segment}`. */
export function forApiRelativePostUrl(segment: ForGatewayPostSegment): string {
  return `/${segment}`
}

/**
 * Absolute URL for a FOR POST endpoint, matching Redux Toolkit `joinUrls(uniswapUrls.forApiUrl, \`/${segment}\`)`
 * used by `fetchBaseQuery` (see `@reduxjs/toolkit` `joinUrls`).
 */
export function joinForApiPath(segment: ForGatewayPostSegment | string): string {
  const base = uniswapUrls.forApiUrl.replace(/\/$/, '')
  const path = segment.replace(/^\//, '')
  return `${base}/${path}`
}

/**
 * `origin` + `pathname` for **nock** scopes. Must match the URL axios receives from `fiatOnRampFetchFn`.
 * Same logic as `packages/uniswap/src/features/fiatOnRamp/api.test.ts` (single source of truth).
 */
export function forApiNockTarget(segment: ForGatewayPostSegment | string): { origin: string; pathname: string } {
  const joined = joinForApiPath(segment)
  if (joined.startsWith('http')) {
    const u = new URL(joined)
    const origin =
      u.port !== ''
        ? `${u.protocol}//${u.hostname}:${u.port}`
        : u.protocol === 'https:'
          ? `https://${u.hostname}:443`
          : u.protocol === 'http:'
            ? `http://${u.hostname}:80`
            : u.origin
    return { origin, pathname: u.pathname }
  }
  const pathname = joined.startsWith('/') ? joined : `/${joined}`
  return { origin: 'http://localhost', pathname }
}
