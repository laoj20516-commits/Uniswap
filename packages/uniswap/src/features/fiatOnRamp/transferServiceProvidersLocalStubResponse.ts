import type { FORServiceProvidersResponse } from 'uniswap/src/features/fiatOnRamp/types'

/**
 * Canonical body for POST /TransferServiceProviders when the backend serves the local stub
 * (`FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB`). Used by web Jest `jestLocalhostApiNocks`;
 * backend mirrors this in `backend/src/routes/for/services/transferServiceProvidersLocalStubResponse.ts`.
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
      },
    ],
  }
}
