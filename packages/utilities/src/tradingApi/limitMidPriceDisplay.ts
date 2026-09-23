/**
 * Limit-order reference mid price display (aligned with app.uniswap.org/limit).
 * Always `NumberType.SwapTradeAmount` + en-US — see `LIMIT_MID_PRICE_DISPLAY_LOCALE`.
 */
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits } from '@ethersproject/units'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- fixed en-US limit mid price (see LIMIT_MID_PRICE_DISPLAY_LOCALE); not user locale context
import { formatNumber } from 'utilities/src/format/localeBased'
import { NumberType } from 'utilities/src/format/types'

/** 与 backend `quoteService.calculations` / 官方限价页一致。 */
export const LIMIT_MID_PRICE_DISPLAY_LOCALE = 'en-US'

/** 信任 API `midPriceFormatted`：仅 trim，不做 parseFloat 重格式化。 */
export function normalizeLimitMidPriceApiString(
  raw: string | undefined | null,
): string | undefined {
  if (typeof raw !== 'string') {
    return undefined
  }
  const trimmed = raw.trim()
  return trimmed === '' ? undefined : trimmed
}

function midPriceRatioFromRaw(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): number | undefined {
  try {
    const amountBN = BigNumber.from(amountRaw)
    const quoteBN = BigNumber.from(quoteRaw)
    if (!amountBN.gt(0)) {
      return undefined
    }
    const amountHuman = formatUnits(amountBN, tokenInDecimals)
    const quoteHuman = formatUnits(quoteBN, tokenOutDecimals)
    const amountNum = parseFloat(amountHuman)
    const quoteNum = parseFloat(quoteHuman)
    if (!Number.isFinite(amountNum) || !Number.isFinite(quoteNum) || amountNum <= 0) {
      return undefined
    }
    const ratio = quoteNum / amountNum
    return Number.isFinite(ratio) ? ratio : undefined
  } catch {
    return undefined
  }
}

/** 每 1 单位 input 对应 output 的人类可读价（SwapTradeAmount）。 */
export function computeLimitMidPriceFormattedFromRaw(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): string | undefined {
  const ratio = midPriceRatioFromRaw(amountRaw, quoteRaw, tokenInDecimals, tokenOutDecimals)
  if (ratio === undefined) {
    return undefined
  }
  return formatNumber({
    input: ratio,
    locale: LIMIT_MID_PRICE_DISPLAY_LOCALE,
    type: NumberType.SwapTradeAmount,
    placeholder: '',
  })
}

/** 与 {@link computeLimitMidPriceFormattedFromRaw} 互为倒数。 */
export function computeLimitMidPriceFormattedInvertedFromRaw(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): string | undefined {
  const ratio = midPriceRatioFromRaw(amountRaw, quoteRaw, tokenInDecimals, tokenOutDecimals)
  if (ratio === undefined || ratio <= 0) {
    return undefined
  }
  const inverted = 1 / ratio
  if (!Number.isFinite(inverted)) {
    return undefined
  }
  return formatNumber({
    input: inverted,
    locale: LIMIT_MID_PRICE_DISPLAY_LOCALE,
    type: NumberType.SwapTradeAmount,
    placeholder: '',
  })
}
