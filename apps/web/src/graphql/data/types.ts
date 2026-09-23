import { PricePoint, fiatOnRampToCurrency } from 'graphql/data/util'
import { buildPartialCurrencyInfo, getCommonBasesForChain } from 'uniswap/src/constants/routing'
import { USDC_OPTIMISM } from 'uniswap/src/constants/tokens'
import {
  Token as GqlToken,
  ProtectionResult,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId, isUniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo, TokenList } from 'uniswap/src/features/dataApi/types'
import {
  buildCurrencyInfo,
  gqlTokenToCurrencyInfo as gqlTokenToCurrencyInfoUniswap,
  GqlTokenLike,
} from 'uniswap/src/features/dataApi/utils'
import { FORSupportedToken } from 'uniswap/src/features/fiatOnRamp/types'
import { isSameAddress } from 'utilities/src/addresses'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { normalizeTokenLogoUrl } from 'uniswap/src/utils/normalizeTokenLogoUrl'

// WEB-3839: Prefer CurrencyInfo over Currency across the web app; new code should use CurrencyInfo.
// gqlTokenToCurrencyInfo is implemented in the shared package (uniswap); this file re-exports with optional token and undefined for null.

export type { GqlTokenLike }

/** Re-export from shared package; accepts optional token and returns undefined instead of null. */
export function gqlTokenToCurrencyInfo(token?: GqlTokenLike | GqlToken | null): CurrencyInfo | undefined {
  if (token == null) {
    return undefined
  }
  return gqlTokenToCurrencyInfoUniswap(token) ?? undefined
}

/** Fiat-on-ramp (Meld) supported token → CurrencyInfo; remains in web (depends on getCommonBasesForChain, FORSupportedToken, fiatOnRampToCurrency). */
export function meldSupportedCurrencyToCurrencyInfo(
  forCurrency: FORSupportedToken,
): CurrencyInfo | undefined {
  if (!isUniverseChainId(Number(forCurrency.chainId))) {
    return undefined
  }

  const supportedChainId = Number(forCurrency.chainId) as UniverseChainId
  const commonBases = getCommonBasesForChain(supportedChainId)

  const currencyInfo = commonBases?.find((base) => {
    if (base.currency.isNative) {
      return !forCurrency.address
    }
    return isSameAddress(base.currency.address, forCurrency.address)
  })

  if (currencyInfo) {
    return {
      ...currencyInfo,
      logoUrl: normalizeTokenLogoUrl(forCurrency.symbol) ?? currencyInfo.logoUrl,
      safetyInfo: {
        tokenList: TokenList.Default,
        protectionResult: ProtectionResult.Benign,
      },
      isSpam: false,
    }
  }

  // Special case for *bridged* USDC on Optimism, which we otherwise don't use in our app.
  if (isSameAddress(forCurrency.address, '0x7f5c764cbc14f9669b88837ca1490cca17c31607')) {
    return buildPartialCurrencyInfo(USDC_OPTIMISM)
  }

  // After `FORSupportedToken.chainId` / `address` (and native `!address`) checks above miss `commonBases` / Optimism bridged USDC:
  // build `Currency` + `currencyId` via `fiatOnRampToCurrency(forCurrency)` (uses `cryptoCurrencyCode`, `displayName`, `symbol`, `cryptoCurrencyChain`; wrong `chainId` + mainnet USDC bytecode is normalized there).
  const currency = fiatOnRampToCurrency(forCurrency)
  if (!currency) {
    return undefined
  }
  return buildCurrencyInfo({
    currency,
    currencyId: currencyId(currency),
    logoUrl: forCurrency.symbol,
    safetyInfo: {
      tokenList: TokenList.Default,
      protectionResult: ProtectionResult.Benign,
    },
    isSpam: false,
  })
}

export type SparklineMap = { [key: string]: PricePoint[] | undefined }
