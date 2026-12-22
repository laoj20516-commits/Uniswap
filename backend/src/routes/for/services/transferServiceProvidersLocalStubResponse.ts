import { getForTransferServiceProvidersLocalStubWidgetUrl } from '../constants/forLocalStubUrls.js'
import type { FORServiceProvidersResponse } from '../forApi.types.js'

/**
 * Canonical body for POST /TransferServiceProviders when the backend serves the local stub
 * (`FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB`).
 *
 * Keep in sync with `packages/uniswap/src/features/fiatOnRamp/transferServiceProvidersLocalStubResponse.ts`
 * and `apps/web/src/test-utils/jestLocalhostApiNocks.ts` (same contract).
 *
 * Implemented here (not re-exported from `packages/uniswap`) because `tsx` loading backend code
 * resolves cross-package `.ts` in a shape that breaks named ESM exports for that dependency.
 */
export function getTransferServiceProvidersLocalStubResponse(): FORServiceProvidersResponse {
  return {
    serviceProviders: [
      {
        serviceProvider: 'meld',
        name: 'Meld (local stub)',
        url: 'https://meldcrypto.com',
        logos: {
          darkLogo: 'https://app.uniswap.org/favicon.png',
          lightLogo: 'https://app.uniswap.org/favicon.png',
        },
        paymentMethods: ['card'],
        widgetUrl: getForTransferServiceProvidersLocalStubWidgetUrl(),
      },
    ],
  }
}
