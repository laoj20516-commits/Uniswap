import type { FORServiceProvidersResponse } from 'uniswap/src/features/fiatOnRamp/types'
import { getForTransferServiceProvidersLocalStubWidgetUrl } from 'utilities/src/fiatOnRamp/forLocalStubUrls'

export const FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL =
  getForTransferServiceProvidersLocalStubWidgetUrl()

/**
 * Canonical body for POST /TransferServiceProviders when the backend serves the local stub
 * (`FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB`). Used by web Jest `jestLocalhostApiNocks`;
 * backend mirrors this in `backend/src/routes/for/services/transferServiceProvidersLocalStubResponse.ts`.
 */
export function getTransferServiceProvidersLocalStubResponse(): FORServiceProvidersResponse {
  const widgetUrl = getForTransferServiceProvidersLocalStubWidgetUrl()
  return {
    serviceProviders: [
      {
        serviceProvider: 'meld',
        name: 'Meld (local stub)',
        url: 'https://meldcrypto.com',
        widgetUrl,
        logos: {
          darkLogo: 'https://app.uniswap.org/favicon.png',
          lightLogo: 'https://app.uniswap.org/favicon.png',
        },
        paymentMethods: ['card'],
      },
    ],
  }
}
