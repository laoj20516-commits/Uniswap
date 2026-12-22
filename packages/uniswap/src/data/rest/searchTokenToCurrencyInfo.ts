import { type Token as SearchToken } from '@uniswap/client-search/dist/search/v1/api_pb'
import { getNativeAddress, NATIVE_TOKEN_PLACEHOLDER } from 'uniswap/src/constants/addresses'
import { parseProtectionInfo, parseSafetyLevel } from 'uniswap/src/data/rest/utils'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import {
  buildCurrency,
  buildCurrencyInfo,
  getCurrencySafetyInfo,
} from 'uniswap/src/features/dataApi/utils'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import { currencyId } from 'uniswap/src/utils/currencyId'

export function searchTokenToCurrencyInfo(token: SearchToken): CurrencyInfo | null {
  const { chainId, address, symbol, name, decimals, logoUrl, feeData } = token
  const safetyLevel = parseSafetyLevel(token.safetyLevel)
  const protectionInfo = parseProtectionInfo(token.protectionInfo)

  if (!chainId || !symbol || !name) {
    return null
  }

  const isNativePlaceholder =
    !address || address.toLowerCase() === NATIVE_TOKEN_PLACEHOLDER.toLowerCase()
  const resolvedAddress = isNativePlaceholder
    ? getNativeAddress(chainId)
    : getValidAddress(address, false, false) ?? getNativeAddress(chainId)

  const currency = buildCurrency({
    chainId,
    address: resolvedAddress,
    decimals,
    symbol,
    name,
    buyFeeBps: feeData?.buyFeeBps,
    sellFeeBps: feeData?.sellFeeBps,
  })

  const safetyInfo = getCurrencySafetyInfo(safetyLevel, protectionInfo)

  if (!currency) {
    return null
  }

  return buildCurrencyInfo({ currency, currencyId: currencyId(currency), logoUrl, safetyInfo })
}
