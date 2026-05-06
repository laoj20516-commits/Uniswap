import { meldSupportedCurrencyToCurrencyInfo } from 'graphql/data/types'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getFiatCurrencyName,
  useAppFiatCurrency,
  useFiatCurrencyComponents,
} from 'uniswap/src/features/fiatCurrency/hooks'
import {
  useFiatOnRampAggregatorSupportedFiatCurrenciesQuery,
  useFiatOnRampAggregatorSupportedTokensQuery,
} from 'uniswap/src/features/fiatOnRamp/api'
import { FORCountry, FiatCurrencyInfo, FiatOnRampCurrency } from 'uniswap/src/features/fiatOnRamp/types'
import { currencyKey } from 'utils/currencyKey'
import { getFiatCurrencyComponents } from 'utils/formatNumbers'

type FiatOnRampCurrencyInfo = {
  meldSupportedFiatCurrency: FiatCurrencyInfo
  notAvailableInThisRegion: boolean
}

export const fallbackCurrencyInfo: FiatCurrencyInfo = {
  ...getFiatCurrencyComponents('en-US', 'USD'),
  symbol: '$',
  name: 'United States Dollar',
  shortName: 'USD',
  code: 'USD',
}

/**
 * Returns the meld-supported fiat currency info based on user-selected country,
 * the local currency active in the user's app settings, with a fallback to USD.
 */
export function useMeldFiatCurrencyInfo(selectedCountry?: FORCountry): FiatOnRampCurrencyInfo {
  const { data: supportedFiatCurrencies } = useFiatOnRampAggregatorSupportedFiatCurrenciesQuery({
    countryCode: selectedCountry?.countryCode ?? 'US',
  })

  const activeLocalCurrency = useAppFiatCurrency()
  const fiatCurrencyComponents = useFiatCurrencyComponents(activeLocalCurrency)
  const { t } = useTranslation()

  const appFiatCurrencySupported =
    supportedFiatCurrencies &&
    supportedFiatCurrencies.fiatCurrencies.some(
      (currency): boolean =>
        activeLocalCurrency.toLowerCase() === currency.fiatCurrencyCode.toLowerCase(),
    )
  const meldSupportedFiatCurrency: FiatCurrencyInfo = useMemo(() => {
    const { name, shortName } = getFiatCurrencyName(t, activeLocalCurrency)
    const activeLocalCurrencyFiatCurrencyInfo: FiatCurrencyInfo = {
      ...fiatCurrencyComponents,
      name,
      shortName,
      code: activeLocalCurrency,
    }
    return appFiatCurrencySupported ? activeLocalCurrencyFiatCurrencyInfo : fallbackCurrencyInfo
  }, [activeLocalCurrency, appFiatCurrencySupported, fiatCurrencyComponents, t])

  return {
    meldSupportedFiatCurrency,
    // Only true once we have a successful payload with an empty list (not loading / not missing key).
    notAvailableInThisRegion:
      supportedFiatCurrencies != null &&
      Array.isArray(supportedFiatCurrencies.fiatCurrencies) &&
      supportedFiatCurrencies.fiatCurrencies.length === 0,
  }
}

/**
 * Maps FOR `supportedTokens` to `CurrencyInfo` via `meldSupportedCurrencyToCurrencyInfo` (`graphql/data/types.ts`).
 * On-ramp `rampDirection` defaults in `fiatOnRampAggregatorApi` when omitted (`packages/uniswap/.../fiatOnRamp/api.ts`).
 * Buy passes `quoteCurrency.currencyInfo.currency` into `useUSDTokenUpdater` → `useUSDCPrice` / `useTrade`; wrong-chain
 * mainnet USDC bytecode is corrected in `fiatOnRampToCurrency` (`graphql/data/util.tsx`).
 */
export function useFiatOnRampSupportedTokens(
  fiatCurrency: FiatCurrencyInfo,
  countryCode?: string,
): { supportedTokens: FiatOnRampCurrency[]; supportedTokensLoading: boolean } {
  const { data: quoteCurrencyOptions, isLoading, isFetching } =
    useFiatOnRampAggregatorSupportedTokensQuery({
      fiatCurrency: fiatCurrency.code,
      countryCode: countryCode ?? 'US',
    })

  const supportedTokens = useMemo(() => {
    const raw = quoteCurrencyOptions?.supportedTokens
    if (!raw?.length) {
      return []
    }
    const seen = new Set<string>()
    const out: FiatOnRampCurrency[] = []
    for (const currency of raw) {
      const currencyInfo = meldSupportedCurrencyToCurrencyInfo(currency)
      if (!currencyInfo) {
        continue
      }
      const key = currencyKey(currencyInfo.currency)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      out.push({ currencyInfo, meldCurrencyCode: currency.cryptoCurrencyCode })
    }
    return out
  }, [quoteCurrencyOptions?.supportedTokens])

  return {
    supportedTokens,
    supportedTokensLoading: isLoading || isFetching,
  }
}
