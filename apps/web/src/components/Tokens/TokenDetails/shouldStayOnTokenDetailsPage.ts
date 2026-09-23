import { Currency } from '@uniswap/sdk-core'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import type { CurrencyState } from 'state/swap/currencyState'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { addressesAreEquivalent } from 'utils/addressesAreEquivalent'

function getCurrencyURLAddress(currency: Currency | null): string {
  if (!currency) {
    return ''
  }

  if (currency.isToken) {
    return currency.address
  }
  return NATIVE_CHAIN_ID
}

/** Whether TDP swap should skip navigation after token selection (incl. bridge pairs). */
export function shouldStayOnTokenDetailsPage({
  tokens,
  tdpAddress,
  tdpChainId,
  isBridgePair,
}: {
  tokens: CurrencyState
  tdpAddress: string
  tdpChainId: UniverseChainId
  isBridgePair?: boolean
}): boolean {
  const inputCurrencyURLAddress = getCurrencyURLAddress(tokens.inputCurrency)
  const outputCurrencyURLAddress = getCurrencyURLAddress(tokens.outputCurrency)

  const inputEquivalent =
    addressesAreEquivalent(inputCurrencyURLAddress, tdpAddress) &&
    tokens.inputCurrency?.chainId === tdpChainId
  const outputEquivalent =
    addressesAreEquivalent(outputCurrencyURLAddress, tdpAddress) &&
    tokens.outputCurrency?.chainId === tdpChainId

  return inputEquivalent || outputEquivalent || !!isBridgePair
}
