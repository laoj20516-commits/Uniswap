/**
 * Pure limit-order market price math (web + backend).
 * `limit_market_price` must not divide by integer `limitPrice` when EXACT_OUTPUT truncates to 0 (e.g. USDC→ETH).
 *
 * SOR / AlphaRouter 只返回 swap 路由与 CurrencyAmount；URA Classic 的 amount/quote 轴与 tokenIn/tokenOut
 * 在 backend 序列化时由 tradeType 决定。展示用 mid 必须经 {@link buildClassicReferenceAmounts}（tokenIn/tokenOut raw），
 * 不能对 classic.amount/quote 直接套 {@link resolveClassicQuoteDecimalsForLimitPrice}（那是 SOR 固定腿轴，仅供整数 limitPrice）。
 */
import { BigNumber } from '@ethersproject/bignumber'
import {
  computeLimitMidPriceFormattedFromRaw,
  computeLimitMidPriceFormattedInvertedFromRaw,
} from 'utilities/src/tradingApi/limitMidPriceDisplay.js'

export type LimitTradeType = 'EXACT_INPUT' | 'EXACT_OUTPUT'

export function buildClassicReferenceAmounts(
  tradeType: LimitTradeType,
  classicAmount: string,
  classicQuote: string,
): { inputRaw: string; outputRaw: string } {
  if (tradeType === 'EXACT_INPUT') {
    return { inputRaw: classicAmount, outputRaw: classicQuote }
  }
  return { inputRaw: classicQuote, outputRaw: classicAmount }
}

/** 官方限价页 mid 轴：tokenIn/tokenOut + SwapTradeAmount（与 app.uniswap.org/limit 一致）。 */
export function computeLimitMarketMidStrings(params: {
  tradeType: LimitTradeType
  classicAmount: string
  classicQuote: string
  tokenInDecimals: number
  tokenOutDecimals: number
}): { midPriceFormatted?: string; midPriceFormattedInverted?: string } {
  const { inputRaw, outputRaw } = buildClassicReferenceAmounts(
    params.tradeType,
    params.classicAmount,
    params.classicQuote,
  )
  return {
    midPriceFormatted: computeLimitMidPriceFormattedFromRaw(
      inputRaw,
      outputRaw,
      params.tokenInDecimals,
      params.tokenOutDecimals,
    ),
    midPriceFormattedInverted: computeLimitMidPriceFormattedInvertedFromRaw(
      inputRaw,
      outputRaw,
      params.tokenInDecimals,
      params.tokenOutDecimals,
    ),
  }
}

export type ResolveLimitOutputAmountParams = {
  tradeType: LimitTradeType
  syncAmountsWithClassic: boolean
  requestAmount: string
  classicAmount: string
  classicQuote: string
  limitPrice: string
  inputDecimals: number
  outputDecimals: number
}

/**
 * Output leg raw amount for LIMIT_ORDER quote payload.
 * @throws when non-sync EXACT_OUTPUT and limitPrice is zero
 */
export function resolveLimitOrderOutputAmountRaw(params: ResolveLimitOutputAmountParams): string {
  const {
    tradeType,
    syncAmountsWithClassic,
    requestAmount,
    classicQuote,
    limitPrice,
    inputDecimals,
    outputDecimals,
  } = params

  const limitPriceBN = BigNumber.from(limitPrice)
  const amountBN = BigNumber.from(requestAmount)

  if (syncAmountsWithClassic) {
    return tradeType === 'EXACT_INPUT'
      ? BigNumber.from(classicQuote).toString()
      : amountBN.toString()
  }

  if (tradeType === 'EXACT_INPUT') {
    const decimalsDiff = outputDecimals - inputDecimals
    const outputAmount =
      decimalsDiff >= 0
        ? amountBN.mul(limitPriceBN).mul(BigNumber.from(10).pow(decimalsDiff))
        : amountBN.mul(limitPriceBN).div(BigNumber.from(10).pow(-decimalsDiff))
    return outputAmount.toString()
  }

  if (limitPriceBN.isZero()) {
    throw new Error('LIMIT_ORDER limit price must be greater than zero')
  }

  const decimalsDiff = inputDecimals - outputDecimals
  const outputAmount =
    decimalsDiff >= 0
      ? amountBN.mul(BigNumber.from(10).pow(decimalsDiff)).div(limitPriceBN)
      : amountBN.div(limitPriceBN.mul(BigNumber.from(10).pow(-decimalsDiff)))
  return outputAmount.toString()
}

/** Integer limitPrice ratio (legacy); often 0 when EXACT_OUTPUT and quote token has fewer decimals than output. */
export function computeIntegerLimitPriceRatio(params: {
  tradeType: LimitTradeType
  amountRaw: string
  quoteRaw: string
  dIn: number
  dOut: number
}): BigNumber {
  const amountBN = BigNumber.from(params.amountRaw)
  const quoteBN = BigNumber.from(params.quoteRaw)
  if (params.tradeType === 'EXACT_INPUT') {
    const den = amountBN.mul(BigNumber.from(10).pow(params.dOut))
    return den.isZero()
      ? BigNumber.from(0)
      : quoteBN.mul(BigNumber.from(10).pow(params.dIn)).div(den)
  }
  const den = quoteBN.mul(BigNumber.from(10).pow(params.dOut))
  return den.isZero()
    ? BigNumber.from(0)
    : amountBN.mul(BigNumber.from(10).pow(params.dIn)).div(den)
}

export function hasValidClassicReferenceAmounts(
  ref: { inputRaw: string; outputRaw: string } | undefined,
): boolean {
  if (!ref) {
    return false
  }
  try {
    return BigNumber.from(ref.inputRaw).gt(0) && BigNumber.from(ref.outputRaw).gt(0)
  } catch {
    return false
  }
}

/**
 * limit_market_price contract: integer `limitPrice` may be 0 (EXACT_OUTPUT truncation);
 * UI must use `classicReferenceAmounts` aligned with nested CLASSIC raw legs.
 */
export function assertLimitMarketPriceQuoteContract(params: {
  tradeType: LimitTradeType
  classicAmount: string
  classicQuote: string
  classicReferenceAmounts?: { inputRaw: string; outputRaw: string }
}): void {
  const ref = params.classicReferenceAmounts
  if (!ref || !hasValidClassicReferenceAmounts(ref)) {
    throw new Error(
      'limit_market_price requires classicReferenceAmounts with positive inputRaw and outputRaw',
    )
  }
  const { inputRaw, outputRaw } = ref
  if (params.tradeType === 'EXACT_OUTPUT') {
    if (inputRaw !== params.classicQuote || outputRaw !== params.classicAmount) {
      throw new Error(
        'EXACT_OUTPUT classicReferenceAmounts must be inputRaw=quote, outputRaw=amount',
      )
    }
    return
  }
  if (inputRaw !== params.classicAmount || outputRaw !== params.classicQuote) {
    throw new Error('EXACT_INPUT classicReferenceAmounts must be inputRaw=amount, outputRaw=quote')
  }
}
