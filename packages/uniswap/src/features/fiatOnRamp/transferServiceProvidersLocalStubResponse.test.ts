import {
  FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL,
  getTransferServiceProvidersLocalStubResponse,
} from 'uniswap/src/features/fiatOnRamp/transferServiceProvidersLocalStubResponse'
import type {
  FORServiceProvider,
  FORServiceProvidersResponse,
} from 'uniswap/src/features/fiatOnRamp/types'
import { getForTransferServiceProvidersLocalStubWidgetUrl } from 'utilities/src/fiatOnRamp/forLocalStubUrls'

describe('getTransferServiceProvidersLocalStubResponse', () => {
  it('should return FORServiceProvidersResponse with one meld provider and required fields', () => {
    const result = getTransferServiceProvidersLocalStubResponse()
    const typed: FORServiceProvidersResponse = result

    expect(typed.serviceProviders).toHaveLength(1)

    const provider = typed.serviceProviders[0]!
    expect(provider).toMatchObject({
      serviceProvider: 'meld',
      name: 'Meld (local stub)',
      url: 'https://meldcrypto.com',
      logos: {
        darkLogo: 'https://app.uniswap.org/favicon.png',
        lightLogo: 'https://app.uniswap.org/favicon.png',
      },
      paymentMethods: ['card'],
      widgetUrl: FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL,
    } satisfies Partial<FORServiceProvider>)

    expect(provider.paymentMethods.length).toBeGreaterThan(0)
    expect(provider.logos.darkLogo).toMatch(/^https:\/\//)
    expect(provider.logos.lightLogo).toMatch(/^https:\/\//)
  })

  it('should set widgetUrl to the exported local stub URL for WEB-4417 embedded-widget path', () => {
    const { serviceProviders } = getTransferServiceProvidersLocalStubResponse()
    const widgetUrl = serviceProviders[0]?.widgetUrl

    expect(widgetUrl).toBe(FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL)
    expect(widgetUrl?.trim()).toBe(widgetUrl)
    expect(widgetUrl?.length).toBeGreaterThan(0)
  })
})

describe('FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL', () => {
  it('should match the utilities canonical local stub widget URL', () => {
    expect(FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL).toBe(
      getForTransferServiceProvidersLocalStubWidgetUrl(),
    )
  })
})
