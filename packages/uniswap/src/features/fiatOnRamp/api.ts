import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import axios from '@laotl5342/axios'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { FOR_API_HEADERS } from 'uniswap/src/features/fiatOnRamp/constants'
import {
  FORGetCountryResponse,
  FORQuote,
  FORQuoteRequest,
  FORQuoteResponse,
  FORServiceProvidersResponse,
  FORSupportedCountriesRequest,
  FORSupportedCountriesResponse,
  FORSupportedFiatCurrenciesRequest,
  FORSupportedFiatCurrenciesResponse,
  FORSupportedTokensRequest,
  FORSupportedTokensResponse,
  FORTransactionRequest,
  FORTransactionResponse,
  FORTransferWidgetUrlRequest,
  FORWidgetUrlRequest,
  FORWidgetUrlResponse,
  OffRampTransferDetailsRequest,
  OffRampTransferDetailsResponse,
  OffRampWidgetUrlRequest,
  RampDirection,
} from 'uniswap/src/features/fiatOnRamp/types'
import { FOR_GATEWAY_POST_SEGMENT, forApiRelativePostUrl } from 'uniswap/src/features/fiatOnRamp/forApiGatewayPaths'
import { transformPaymentMethods } from 'uniswap/src/features/fiatOnRamp/utils'

/**
 * FOR gateway contract (`FOR_API_CONTRACT.md`): `rampDirection` is optional on several POST bodies.
 * Callers that omit it are treated as **on-ramp (Buy)**; off-ramp must pass `RampDirection.OFFRAMP` explicitly.
 */
function withDefaultOnRampRampDirection<T extends { rampDirection?: RampDirection }>(body: T): T {
  if (body.rampDirection !== undefined) {
    return body
  }
  return { ...body, rampDirection: RampDirection.ONRAMP }
}

/**
 * RTK `fetchBaseQuery` uses global `fetch`. In Node 18+, that is undici and does not
 * flow through `http`/`https`, so **nock** (and similar interceptors) never see requests.
 * `@laotl5342/axios` uses the Node HTTP stack in Jest and the usual adapters elsewhere.
 */
async function fiatOnRampFetchFn(input: RequestInfo, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : new Request(input, init)
  const url = request.url
  const method = request.method.toUpperCase()
  let data: unknown
  if (method !== 'GET' && method !== 'HEAD') {
    const raw = await request.text()
    if (raw.length > 0) {
      const contentType = request.headers.get('content-type') ?? ''
      data = contentType.includes('application/json') ? (JSON.parse(raw) as unknown) : raw
    }
  }
  const headers: Record<string, string> = {}
  request.headers.forEach((value: string, key: string) => {
    headers[key] = value
  })
  const ax = await axios.request({
    url,
    method,
    data,
    headers,
    validateStatus: () => true,
    signal: request.signal,
  })
  const body =
    ax.data === undefined || ax.data === null
      ? null
      : typeof ax.data === 'string'
        ? ax.data
        : JSON.stringify(ax.data)
  const responseHeaders = new Headers()
  const axHeaders = ax.headers
  const asRecord =
    axHeaders &&
    typeof axHeaders === 'object' &&
    'toJSON' in axHeaders &&
    typeof (axHeaders as { toJSON?: () => Record<string, unknown> }).toJSON === 'function'
      ? (axHeaders as { toJSON: () => Record<string, unknown> }).toJSON()
      : (axHeaders as Record<string, unknown>)
  if (asRecord) {
    for (const [key, value] of Object.entries(asRecord)) {
      if (value == null) {
        continue
      }
      responseHeaders.set(key, Array.isArray(value) ? value.join(', ') : String(value))
    }
  }
  if (!responseHeaders.has('content-type') && typeof body === 'string' && body.length > 0) {
    responseHeaders.set('content-type', 'application/json')
  }
  return new Response(body, {
    status: ax.status,
    statusText: ax.statusText,
    headers: responseHeaders,
  })
}

export const fiatOnRampAggregatorApi = createApi({
  reducerPath: 'fiatOnRampAggregatorApi-uniswap',
  baseQuery: fetchBaseQuery({
    baseUrl: uniswapUrls.forApiUrl,
    headers: FOR_API_HEADERS,
    fetchFn: fiatOnRampFetchFn,
  }),
  endpoints: (builder) => ({
    fiatOnRampAggregatorCountryList: builder.query<FORSupportedCountriesResponse, FORSupportedCountriesRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.SupportedCountries),
        body: withDefaultOnRampRampDirection(request),
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorGetCountry: builder.query<FORGetCountryResponse, void>({
      query: () => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.GetCountry),
        body: {},
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorCryptoQuote: builder.query<FORQuoteResponse, FORQuoteRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.Quote),
        body: withDefaultOnRampRampDirection(request),
        method: 'POST',
      }),
      keepUnusedDataFor: 0,
      transformResponse: (response: FORQuoteResponse) => ({
        ...response,
        quotes: response.quotes?.map((quote: FORQuote) => ({
          ...quote,
          serviceProviderDetails: {
            ...quote.serviceProviderDetails,
            paymentMethods: transformPaymentMethods(quote.serviceProviderDetails.paymentMethods),
          },
        })),
      }),
    }),
    fiatOnRampAggregatorTransferServiceProviders: builder.query<FORServiceProvidersResponse, void>({
      query: () => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.TransferServiceProviders),
        body: {},
        method: 'POST',
      }),
      keepUnusedDataFor: 60 * 60, // 1 hour
    }),
    fiatOnRampAggregatorSupportedTokens: builder.query<FORSupportedTokensResponse, FORSupportedTokensRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.SupportedTokens),
        body: withDefaultOnRampRampDirection(request),
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorSupportedFiatCurrencies: builder.query<
      FORSupportedFiatCurrenciesResponse,
      FORSupportedFiatCurrenciesRequest
    >({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.SupportedFiatCurrencies),
        body: withDefaultOnRampRampDirection(request),
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorWidget: builder.query<FORWidgetUrlResponse, FORWidgetUrlRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.WidgetUrl),
        body: request,
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorTransferWidget: builder.query<FORWidgetUrlResponse, FORTransferWidgetUrlRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.TransferWidgetUrl),
        body: request,
        method: 'POST',
      }),
    }),
    /**
     * Fetches a fiat onramp transaction by its ID. sessionId is required.
     */
    fiatOnRampAggregatorTransaction: builder.query<
      FORTransactionResponse,
      FORTransactionRequest
    >({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.Transaction),
        body: request,
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorOffRampWidget: builder.query<FORWidgetUrlResponse, OffRampWidgetUrlRequest>({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.OffRampWidgetUrl),
        body: request,
        method: 'POST',
      }),
    }),
    fiatOnRampAggregatorOffRampTransferDetails: builder.query<
      OffRampTransferDetailsResponse,
      OffRampTransferDetailsRequest
    >({
      query: (request) => ({
        url: forApiRelativePostUrl(FOR_GATEWAY_POST_SEGMENT.OffRampTransferDetails),
        body: request,
        method: 'POST',
      }),
    }),
  }),
})

export const {
  useFiatOnRampAggregatorCountryListQuery,
  useFiatOnRampAggregatorGetCountryQuery,
  useFiatOnRampAggregatorCryptoQuoteQuery,
  useFiatOnRampAggregatorTransferServiceProvidersQuery,
  useFiatOnRampAggregatorSupportedTokensQuery,
  useFiatOnRampAggregatorSupportedFiatCurrenciesQuery,
  useFiatOnRampAggregatorWidgetQuery,
  useLazyFiatOnRampAggregatorWidgetQuery,
  useFiatOnRampAggregatorTransferWidgetQuery,
  useLazyFiatOnRampAggregatorTransferWidgetQuery,
  useFiatOnRampAggregatorOffRampWidgetQuery,
} = fiatOnRampAggregatorApi
