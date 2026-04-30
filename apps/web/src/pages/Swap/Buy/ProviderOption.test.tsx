/**
 * Integration-style tests: real {@link AppTestProviders} (Redux + RTK Query middleware),
 * real {@link ProviderOption} + {@link FORQuoteItem}. HTTP is stubbed with **nock** only
 * (same stack as production: axios → fetchFn in `fiatOnRampAggregatorApi`).
 *
 * Nock `origin` + `pathname` come from {@link forApiNockTarget} — identical to
 * `packages/uniswap/.../api.test.ts` and to the URL RTK `joinUrls` builds for `WidgetUrl`.
 */
import { ProviderOption } from 'pages/Swap/Buy/ProviderOption'
import { mockServiceProvider } from 'pages/Swap/Buy/test/constants'
import nock from 'nock'
import { act, screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import store from 'state'
import { FiatOnRampTransactionStatus, FiatOnRampTransactionType } from 'state/fiatOnRampTransactions/types'
import { fiatOnRampAggregatorApi } from 'uniswap/src/features/fiatOnRamp/api'
import { FOR_GATEWAY_POST_SEGMENT, forApiNockTarget } from 'uniswap/src/features/fiatOnRamp/forApiGatewayPaths'
import type { FORCountry, FORQuote, FiatCurrencyInfo } from 'uniswap/src/features/fiatOnRamp/types'
import { getFiatCurrencyComponents } from 'utils/formatNumbers'
import userEvent from '@testing-library/user-event'

const selectedCountry: FORCountry = {
  countryCode: 'US',
  displayName: 'United States',
  state: 'NY',
}

const meldSupportedFiatCurrency: FiatCurrencyInfo = {
  ...getFiatCurrencyComponents('en-US', 'USD'),
  symbol: '$',
  name: 'United States Dollar',
  shortName: 'USD',
  code: 'USD',
}

function buildQuote(overrides: Partial<FORQuote> = {}): FORQuote {
  return {
    countryCode: 'US',
    sourceAmount: 100,
    sourceCurrencyCode: 'USD',
    destinationAmount: 0.05,
    destinationCurrencyCode: 'ETH',
    totalFee: 2,
    isMostRecentlyUsedProvider: false,
    serviceProviderDetails: mockServiceProvider,
    ...overrides,
  }
}

describe('ProviderOption', () => {
  const walletAddress = '0x0000000000000000000000000000000000000abc'
  let windowOpenSpy: jest.SpyInstance

  beforeEach(() => {
    windowOpenSpy = jest.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(async () => {
    windowOpenSpy.mockRestore()
    nock.cleanAll()
    await act(async () => {
      store.dispatch(fiatOnRampAggregatorApi.util.resetApiState())
    })
  })

  it('should open quote.widgetUrl without calling WidgetUrl when gateway embeds URL on Quote', async () => {
    const setConnectedProvider = jest.fn()
    const setErrorProvider = jest.fn()
    const quote = buildQuote({ widgetUrl: 'https://gateway.example/buy-widget-from-quote' })

    const user = userEvent.setup()
    await renderAndFlush(
      <ProviderOption
        quote={quote}
        inputAmount="100"
        meldSupportedFiatCurrency={meldSupportedFiatCurrency}
        quoteCurrencyCode="ETH"
        selectedCountry={selectedCountry}
        walletAddress={walletAddress}
        setConnectedProvider={setConnectedProvider}
        setErrorProvider={setErrorProvider}
      />,
    )

    await user.click(screen.getByText('Test Provider'))

    expect(windowOpenSpy).toHaveBeenCalledWith('https://gateway.example/buy-widget-from-quote', '_blank')
    expect(setConnectedProvider).toHaveBeenCalledWith(mockServiceProvider)
    expect(setErrorProvider).not.toHaveBeenCalled()

    const accountTxs = store.getState().fiatOnRampTransactions[walletAddress]
    expect(accountTxs).toBeDefined()
    const ids = Object.keys(accountTxs ?? {})
    expect(ids).toHaveLength(1)
    expect(accountTxs?.[ids[0]!]).toMatchObject({
      account: walletAddress,
      status: FiatOnRampTransactionStatus.INITIATED,
      type: FiatOnRampTransactionType.BUY,
      provider: mockServiceProvider.serviceProvider,
    })
  })

  it('should POST WidgetUrl via lazy query and open returned URL when quote has no widgetUrl', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.WidgetUrl)
    nock(origin).post(pathname).reply(200, { id: 'w1', widgetUrl: 'https://widget-api.example/session' })

    const setConnectedProvider = jest.fn()
    const setErrorProvider = jest.fn()
    const quote = buildQuote()

    const user = userEvent.setup()
    await renderAndFlush(
      <ProviderOption
        quote={quote}
        inputAmount="100"
        meldSupportedFiatCurrency={meldSupportedFiatCurrency}
        quoteCurrencyCode="ETH"
        selectedCountry={selectedCountry}
        walletAddress={walletAddress}
        setConnectedProvider={setConnectedProvider}
        setErrorProvider={setErrorProvider}
      />,
    )

    await user.click(screen.getByText('Test Provider'))

    await waitFor(() => {
      expect(windowOpenSpy).toHaveBeenCalledWith('https://widget-api.example/session', '_blank')
    })
    expect(setConnectedProvider).toHaveBeenCalledWith(mockServiceProvider)
    expect(setErrorProvider).not.toHaveBeenCalled()
  })

  it('should call setErrorProvider when WidgetUrl request fails', async () => {
    const { origin, pathname } = forApiNockTarget(FOR_GATEWAY_POST_SEGMENT.WidgetUrl)
    nock(origin).post(pathname).reply(502, { error: 'bad gateway' })

    const setConnectedProvider = jest.fn()
    const setErrorProvider = jest.fn()
    const quote = buildQuote()

    const user = userEvent.setup()
    await renderAndFlush(
      <ProviderOption
        quote={quote}
        inputAmount="100"
        meldSupportedFiatCurrency={meldSupportedFiatCurrency}
        quoteCurrencyCode="ETH"
        selectedCountry={selectedCountry}
        walletAddress={walletAddress}
        setConnectedProvider={setConnectedProvider}
        setErrorProvider={setErrorProvider}
      />,
    )

    await user.click(screen.getByText('Test Provider'))

    await waitFor(() => {
      expect(setErrorProvider).toHaveBeenCalledWith(mockServiceProvider)
    })
    expect(windowOpenSpy).not.toHaveBeenCalled()
    expect(setConnectedProvider).not.toHaveBeenCalled()
  })
})
