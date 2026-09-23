import type { Currency } from '@uniswap/sdk-core'
import { findPermissionedToken } from 'uniswap/src/data/permissionedTokens/registry'

function currencyTokenAddress(currency: Currency | undefined): string | undefined {
  if (!currency || currency.isNative) {
    return undefined
  }
  return currency.wrapped.address
}

export function lookupPermissionedSwapPair({
  inputCurrency,
  outputCurrency,
}: {
  inputCurrency?: Currency
  outputCurrency?: Currency
}): {
  isPermissioned: boolean
  inputAdapterAddress?: string
  outputAdapterAddress?: string
} {
  const inputMatch = findPermissionedToken(inputCurrency?.chainId, currencyTokenAddress(inputCurrency))
  const outputMatch = findPermissionedToken(outputCurrency?.chainId, currencyTokenAddress(outputCurrency))
  return {
    isPermissioned: Boolean(inputMatch || outputMatch),
    inputAdapterAddress: inputMatch?.adapterAddress,
    outputAdapterAddress: outputMatch?.adapterAddress,
  }
}

/**
 * Local permissioned-pair probe. Uses the local token registry so create-position
 * can prefill official PermissionedHooks without calling the production Trading API.
 */
export function usePermissionedSwapPair({
  inputCurrency,
  outputCurrency,
}: {
  inputCurrency?: Currency
  outputCurrency?: Currency
  walletAddress?: string
}): {
  isPermissioned: boolean
  isLoading: boolean
  inputAdapterAddress?: string
  outputAdapterAddress?: string
} {
  const result = lookupPermissionedSwapPair({ inputCurrency, outputCurrency })
  return {
    ...result,
    isLoading: false,
  }
}
