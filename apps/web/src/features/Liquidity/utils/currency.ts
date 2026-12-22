import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Token } from '@uniswap/sdk-core'
import { nativeOnChain, WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import { areCurrenciesEqual } from 'uniswap/src/utils/currencyId'
import { PositionField } from '~/types/position'

export function getCurrencyForProtocol(
  currency: Currency,
  protocolVersion: ProtocolVersion.V2 | ProtocolVersion.V3,
): Token
export function getCurrencyForProtocol(
  currency: Maybe<Currency>,
  protocolVersion: ProtocolVersion.V2 | ProtocolVersion.V3,
): Token | undefined
export function getCurrencyForProtocol(currency: Currency, protocolVersion: ProtocolVersion.V4): Currency
export function getCurrencyForProtocol(currency: Maybe<Currency>, protocolVersion: ProtocolVersion.V4): Maybe<Currency>
export function getCurrencyForProtocol(
  currency: Maybe<Currency>,
  protocolVersion: ProtocolVersion.UNSPECIFIED | ProtocolVersion.V2 | ProtocolVersion.V3 | ProtocolVersion.V4,
): Maybe<Currency>
/**
 * Gets the currency or token that each protocol expects. For v2 + v3 if the native currency is passed then we return the wrapped version.
 * For v4 if a wrapped native token is passed then we return the native currency.
 */
export function getCurrencyForProtocol(
  currency: Maybe<Currency>,
  protocolVersion: ProtocolVersion,
): Currency | Token | undefined {
  if (!currency) {
    return undefined
  }

  if (protocolVersion === ProtocolVersion.V4) {
    const wrappedNative = WRAPPED_NATIVE_CURRENCY[currency.chainId]
    if (areCurrenciesEqual(wrappedNative, currency)) {
      return nativeOnChain(currency.chainId)
    }

    return currency
  }

  if (currency.isToken) {
    return currency
  }

  return currency.wrapped
}

export function getBaseAndQuoteCurrencies<T extends Maybe<Currency>>(
  sortedCurrencies: { [field in PositionField]: T },
  inverted: boolean,
): { baseCurrency: T; quoteCurrency: T } {
  return inverted
    ? { baseCurrency: sortedCurrencies.TOKEN1, quoteCurrency: sortedCurrencies.TOKEN0 }
    : { baseCurrency: sortedCurrencies.TOKEN0, quoteCurrency: sortedCurrencies.TOKEN1 }
}
