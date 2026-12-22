/**
 * Limit UI price strings — aligned with app.uniswap.org/limit (SwapTradeAmount + en-US).
 * Re-export shared utilities so the limit subtree imports one module.
 */
import { Locale } from 'uniswap/src/features/language/constants'

/** `formatCurrencyAmount` / `formatNumber` locale for limit price UI (matches utilities `LIMIT_MID_PRICE_DISPLAY_LOCALE`). */
export const LIMIT_PRICE_FORMAT_LOCALE = Locale.EnglishUnitedStates

export { normalizeLimitMidPriceApiString } from 'utilities/src/tradingApi/limitMidPriceDisplay'
