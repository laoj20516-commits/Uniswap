/**
 * Integration-style tests for `fiatOnRampAggregatorApi`: real Redux Toolkit store + RTK Query middleware,
 * with **nock** only to stub HTTP (production uses axios-backed `fetchFn` so Node hits `http`/`https`).
 *
 * Use default `subscribe: true` on `initiate` (or omit the options arg). With RTK Query 1.9 + `subscribe: false`,
 * the first request can resolve via `skippedSynchronously` without awaiting the thunk, so nock never runs.
 */
import { configureStore } from '@reduxjs/toolkit'
import nock from 'nock'
import { fiatOnRampAggregatorApi } from 'uniswap/src/features/fiatOnRamp/api'
import { FOR_GATEWAY_POST_SEGMENT, forApiNockTarget } from 'uniswap/src/features/fiatOnRamp/forApiGatewayPaths'
import type { FORQuoteResponse, FORServiceProvidersResponse } from 'uniswap/src/features/fiatOnRamp/types'
import { RampDirection } from 'uniswap/src/features/fiatOnRamp/types'

// Return type is inferred from RTK `configureStore` + `concat(fiatOnRampAggregatorApi.middleware)` (thunk-aware dispatch).
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- explicit `Store` widens dispatch and breaks `store.dispatch(initiate(...))` typing.
function makeTestStore() {
  return configureStore({
    reducer: {
      [fiatOnRampAggregatorApi.reducerPath]: fiatOnRampAggregatorApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false }).concat(fiatOnRampAggregatorApi.middleware),
  })
}

function parsePostedBody(body: unknown): Record<string, unknown> {
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(body)) {
    return parsePostedBody(body.toString('utf8'))
  }
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  if (body && typeof body === 'object' && body instanceof Uint8Array) {
    return parsePostedBody(Buffer.from(body).toString('utf8'))
  }
  return (body ?? {}) as Record<string, unknown>
}

describe('fiatOnRampAggregatorApi', () => {
  let store: ReturnType<typeof makeTestStore>

  beforeEach(() => {
    store = makeTestStore()
  })

  afterEach(() => {
    nock.cleanAll()
    store.dispatch(fiatOnRampAggregatorApi.util.resetApiState())
  })

  it('should POST SupportedTokens with default rampDirection ONRAMP when omitted', async () => {
    let posted: Record<string, unknown> = {}
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.SupportedTokens)
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, {
        supportedTokens: [
          {
            cryptoCurrencyCode: 'ETH',
            displayName: 'Ethereum',
            address: '',
            cryptoCurrencyChain: 'ETHEREUM',
            chainId: '1',
            symbol: 'ETH',
          },
        ],
      })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorSupportedTokens.initiate({
        fiatCurrency: 'USD',
        countryCode: 'US',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(posted.fiatCurrency).toBe('USD')
    expect(posted.countryCode).toBe('US')
    expect(posted.rampDirection).toBe(RampDirection.ONRAMP)
    expect(result.data?.supportedTokens).toHaveLength(1)
    expect(result.data?.supportedTokens?.[0]?.cryptoCurrencyCode).toBe('ETH')
  })

  it('should preserve explicit OFFRAMP on SupportedTokens', async () => {
    let posted: Record<string, unknown> = {}
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.SupportedTokens)
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, { supportedTokens: [] })

    await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorSupportedTokens.initiate({
        fiatCurrency: 'USD',
        countryCode: 'US',
        rampDirection: RampDirection.OFFRAMP,
      }),
    )

    expect(posted.rampDirection).toBe(RampDirection.OFFRAMP)
  })

  it('should POST SupportedFiatCurrencies with default rampDirection ONRAMP when omitted', async () => {
    let posted: Record<string, unknown> = {}
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.SupportedFiatCurrencies)
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, {
        fiatCurrencies: [{ fiatCurrencyCode: 'USD', displayName: 'US Dollar', symbol: '$' }],
      })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorSupportedFiatCurrencies.initiate({
        countryCode: 'US',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(posted.countryCode).toBe('US')
    expect(posted.rampDirection).toBe(RampDirection.ONRAMP)
    expect(result.data?.fiatCurrencies?.[0]?.fiatCurrencyCode).toBe('USD')
  })

  it('should POST SupportedCountries with default rampDirection ONRAMP when omitted', async () => {
    let posted: Record<string, unknown> = {}
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.SupportedCountries)
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, {
        supportedCountries: [{ countryCode: 'US', displayName: 'United States', state: undefined }],
      })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorCountryList.initiate({}),
    )

    expect(result.error).toBeUndefined()
    expect(posted.rampDirection).toBe(RampDirection.ONRAMP)
    expect(result.data?.supportedCountries?.[0]?.countryCode).toBe('US')
  })

  it('should POST Quote with default rampDirection ONRAMP and run transformResponse', async () => {
    let posted: Record<string, unknown> = {}
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.Quote)
    const quotePayload: FORQuoteResponse = {
      quotes: [
        {
          countryCode: 'US',
          sourceAmount: 100,
          sourceCurrencyCode: 'USD',
          destinationAmount: 0.05,
          destinationCurrencyCode: 'ETH',
          totalFee: 2,
          isMostRecentlyUsedProvider: false,
          widgetUrl: 'https://gateway.example/widget-from-quote',
          serviceProviderDetails: {
            serviceProvider: 'test',
            name: 'Test Provider',
            url: 'https://example.com',
            logos: { darkLogo: 'd', lightLogo: 'l' },
            paymentMethods: ['card', 'apple_pay'],
          },
        },
      ],
      message: null,
      error: null,
    }
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, quotePayload)

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorCryptoQuote.initiate({
        countryCode: 'US',
        destinationCurrencyCode: 'ETH',
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
        walletAddress: '0x0000000000000000000000000000000000000001',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(posted.rampDirection).toBe(RampDirection.ONRAMP)
    expect(result.data?.quotes).toHaveLength(1)
    expect(
      Array.isArray(result.data?.quotes?.[0]?.serviceProviderDetails?.paymentMethods),
    ).toBe(true)
    expect(result.data?.quotes?.[0]?.widgetUrl).toBe('https://gateway.example/widget-from-quote')
  })

  it('should POST GetCountry and return payload', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.GetCountry)
    nock(origin).post(pathname).reply(200, {
      countryCode: 'US',
      displayName: 'United States',
      state: undefined,
    })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorGetCountry.initiate(undefined),
    )

    expect(result.error).toBeUndefined()
    expect(result.data?.countryCode).toBe('US')
  })

  it('should POST TransferServiceProviders', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.TransferServiceProviders)
    const body: FORServiceProvidersResponse = {
      serviceProviders: [
        {
          serviceProvider: 'p',
          name: 'P',
          url: 'https://example.com',
          logos: { darkLogo: 'd', lightLogo: 'l' },
          paymentMethods: ['card'],
          widgetUrl: 'https://gateway.example/transfer-widget',
        },
      ],
    }
    nock(origin).post(pathname).reply(200, body)

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorTransferServiceProviders.initiate(undefined),
    )

    expect(result.error).toBeUndefined()
    expect(result.data?.serviceProviders).toHaveLength(1)
    expect(result.data?.serviceProviders?.[0]?.widgetUrl).toBe('https://gateway.example/transfer-widget')
  })

  it('should POST WidgetUrl without rampDirection merge', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.WidgetUrl)
    let posted: Record<string, unknown> = {}
    nock(origin)
      .post(pathname, (body) => {
        posted = parsePostedBody(body)
        return true
      })
      .reply(200, { id: 'w1', widgetUrl: 'https://widget.example' })

    const widgetReq = {
      sourceAmount: 50,
      sourceCurrencyCode: 'USD',
      destinationCurrencyCode: 'ETH',
      countryCode: 'US',
      serviceProvider: 'sp',
      walletAddress: '0x0000000000000000000000000000000000000002',
      externalSessionId: 'sess',
    }

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorWidget.initiate(widgetReq),
    )

    expect(result.error).toBeUndefined()
    expect(posted.rampDirection).toBeUndefined()
    expect(result.data?.widgetUrl).toContain('widget')
  })

  it('should POST TransferWidgetUrl', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.TransferWidgetUrl)
    nock(origin).post(pathname).reply(200, { id: 'tw', widgetUrl: 'https://transfer.example' })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorTransferWidget.initiate({
        serviceProvider: 'sp',
        walletAddress: '0x0000000000000000000000000000000000000003',
        externalSessionId: 'ext',
        redirectUrl: 'https://app.uniswap.org/callback',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(result.data?.id).toBe('tw')
  })

  it('should POST Transaction', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.Transaction)
    nock(origin).post(pathname).reply(200, { transaction: undefined })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorTransaction.initiate({
        sessionId: 'abc',
        forceFetch: false,
      }),
    )

    expect(result.error).toBeUndefined()
    expect(result.data).toEqual({ transaction: undefined })
  })

  it('should POST OffRampWidgetUrl', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.OffRampWidgetUrl)
    nock(origin).post(pathname).reply(200, { id: 'off', widgetUrl: 'https://off.example' })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorOffRampWidget.initiate({
        sourceAmount: 10,
        baseCurrencyCode: 'ETH',
        refundWalletAddress: '0x0000000000000000000000000000000000000004',
        countryCode: 'US',
        quoteCurrencyCode: 'USD',
        serviceProvider: 'sp',
        externalSessionId: 'off-sess',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(result.data?.id).toBe('off')
  })

  it('should POST OffRampTransferDetails', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.OffRampTransferDetails)
    nock(origin).post(pathname).reply(200, {
      chainId: '1',
      provider: 'p',
      tokenAddress: '0x1',
      baseCurrencyCode: 'ETH',
      baseCurrencyAmount: 1,
      depositWalletAddress: '0x2',
      logos: { darkLogo: 'd', lightLogo: 'l', darkFullLogo: 'df', lightFullLogo: 'lf' },
    })

    const result = await store.dispatch(
      fiatOnRampAggregatorApi.endpoints.fiatOnRampAggregatorOffRampTransferDetails.initiate({
        sessionId: 'sid',
      }),
    )

    expect(result.error).toBeUndefined()
    expect(result.data?.provider).toBe('p')
    expect(result.data?.chainId).toBe('1')
  })
})
