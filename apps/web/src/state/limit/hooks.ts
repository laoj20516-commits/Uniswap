import { Currency, CurrencyAmount, Price, TradeType } from '@uniswap/sdk-core'
import { useAccount } from 'hooks/useAccount'
import JSBI from 'jsbi'
import { useCurrencyBalances } from 'lib/hooks/useCurrencyBalance'
import tryParseCurrencyAmount from 'lib/utils/tryParseCurrencyAmount'
import { useEffect, useMemo, useState } from 'react'
import { expiryToDeadlineSeconds } from 'state/limit/expiryToDeadlineSeconds'
import { LimitState } from 'state/limit/types'
import { getWrapInfo } from 'state/routing/gas'
import {
  LimitOrderMarketPriceFields,
  LimitOrderTrade,
  QuoteIntent,
  RouterPreference,
  SubmittableTrade,
  SwapFeeInfo,
  WrapInfo,
} from 'state/routing/types'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { getUSDCostPerGas, isClassicTrade } from 'state/routing/utils'
import { useSwapAndLimitContext } from 'state/swap/useSwapContext'
import { currencyForOptionalApi } from 'state/swap/currencyState'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { CurrencyField } from 'uniswap/src/types/currency'

export type LimitInfo = {
  currencyBalances: { [field in CurrencyField]?: CurrencyAmount<Currency> }
  parsedAmounts: { [field in CurrencyField]?: CurrencyAmount<Currency> }
  parsedLimitPrice?: Price<Currency, Currency>
  limitOrderTrade?: LimitOrderTrade
  /** 限价页参考市价：仅当报价为 LIMIT_ORDER 且 `TradeResult.limitOrderQuote`（`LimitOrderMarketPriceFields`）有值。 */
  marketPrice?: Price<Currency, Currency>
  /**
   * Same {@link SwapFeeInfo} as `limitOrderTrade.swapFee` and Classic routing quotes: from
   * `useMarketPriceAndFee` → spot-route `trade.swapFee`, mapped from URA quote
   * `portionBips` / `portionAmount` / `portionRecipient` via `getSwapFee` in `state/routing/utils.ts`.
   * UI (main form + confirm modal) should treat this as the canonical fee for display; backend
   * contract matches Trading API quote portion fields (see `SwapFeeInfo` JSDoc).
   */
  fee?: SwapFeeInfo
  /**
   * 与嵌套 CLASSIC `midPriceFormatted` 逐字符一致（`straight`）；反转时用 `inverted`（同后端倒数 toFixed(6)）。
   * 双跳非原生行情无单一 mid 时不提供，回退 `LimitForm` 内 formatter。
   */
  marketMidPriceStrings?: { straight: string; inverted?: string }
}

function isStablecoin(currency?: Currency | null): boolean {
  return (
    currency != null &&
    isUniverseChainId(currency.chainId) &&
    getChainInfo(currency.chainId).stablecoins.some((stablecoin) => stablecoin.equals(currency))
  )
}

function isEthOrBtc(currency?: Currency | null): boolean {
  if (!currency) {
    return false
  }
  // Native or wrapped native (ETH, MATIC, CELO, etc.) — guard against unsupported chains
  if (isUniverseChainId(currency.chainId)) {
    if (currency.isNative || nativeOnChain(currency.chainId).wrapped.equals(currency)) {
      return true
    }
  }
  // WBTC, BTCB (wrapped BTC)
  return currency.isToken && !!currency.symbol && ['WBTC', 'BTCB'].includes(currency.symbol)
}

// By default, inputCurrency is base currency and outputCurrency is quote currency
// Prefer: (1) stablecoin as quote, (2) ETH/BTC as base when neither is stablecoin
export function getDefaultPriceInverted(
  inputCurrency?: Currency | null,
  outputCurrency?: Currency | null,
): boolean {
  const [isInputStablecoin, isOutputStablecoin] = [
    isStablecoin(inputCurrency),
    isStablecoin(outputCurrency),
  ]
  const [isInputEthOrBtc, isOutputEthOrBtc] = [
    isEthOrBtc(inputCurrency),
    isEthOrBtc(outputCurrency),
  ]

  // If only one is stablecoin: prefer stablecoin as quote (denomination)
  if (isInputStablecoin && !isOutputStablecoin) {
    return true
  }
  if (!isInputStablecoin && isOutputStablecoin) {
    return false
  }

  // Neither is stablecoin: prefer ETH/BTC as base
  if (isOutputEthOrBtc && !isInputEthOrBtc) {
    return true
  }
  if (isInputEthOrBtc && !isOutputEthOrBtc) {
    return false
  }

  return false
}

export function useDerivedLimitInfo(state: LimitState): LimitInfo {
  const account = useAccount()
  const { inputAmount, outputAmount, limitPriceInverted } = state
  const {
    currencyState: { inputCurrency, outputCurrency },
  } = useSwapAndLimitContext()

  const relevantTokenBalances = useCurrencyBalances(
    account.address,
    useMemo(
      () => [inputCurrency ?? undefined, outputCurrency ?? undefined],
      [inputCurrency, outputCurrency],
    ),
  )

  const currencyBalances = useMemo(
    () => ({
      [CurrencyField.INPUT]: relevantTokenBalances[0],
      [CurrencyField.OUTPUT]: relevantTokenBalances[1],
    }),
    [relevantTokenBalances],
  )

  const parsedLimitPrice = useMemo(() => {
    if (!inputCurrency || !outputCurrency || !state.limitPrice) {
      return undefined
    }

    const [baseCurrency, quoteCurrency] = limitPriceInverted
      ? [outputCurrency, inputCurrency]
      : [inputCurrency, outputCurrency]

    const parsedLimitPriceQuoteAmount = tryParseCurrencyAmount(state.limitPrice, quoteCurrency)
    if (!parsedLimitPriceQuoteAmount) {
      return undefined
    }

    return new Price(
      baseCurrency,
      quoteCurrency,
      JSBI.BigInt(10 ** baseCurrency.decimals),
      parsedLimitPriceQuoteAmount.quotient,
    )
  }, [inputCurrency, limitPriceInverted, outputCurrency, state.limitPrice])

  const parsedAmounts = useMemo(() => {
    let parsedInputAmount
    let parsedOutputAmount
    const limitPrice = limitPriceInverted ? parsedLimitPrice?.invert() : parsedLimitPrice

    if (state.isInputAmountFixed) {
      parsedInputAmount = tryParseCurrencyAmount(inputAmount, currencyForOptionalApi(inputCurrency))
      parsedOutputAmount = !limitPrice
        ? tryParseCurrencyAmount(outputAmount, currencyForOptionalApi(outputCurrency))
        : parsedInputAmount && limitPrice.quote(parsedInputAmount)
    } else {
      parsedOutputAmount = tryParseCurrencyAmount(outputAmount, currencyForOptionalApi(outputCurrency))
      parsedInputAmount = !limitPrice
        ? tryParseCurrencyAmount(inputAmount, currencyForOptionalApi(inputCurrency))
        : parsedOutputAmount && limitPrice.invert().quote(parsedOutputAmount)
    }

    return {
      [CurrencyField.INPUT]: parsedInputAmount,
      [CurrencyField.OUTPUT]: parsedOutputAmount,
    }
  }, [
    inputAmount,
    inputCurrency,
    limitPriceInverted,
    outputAmount,
    outputCurrency,
    parsedLimitPrice,
    state.isInputAmountFixed,
  ])

  const { marketPrice, fee: swapFee, marketMidPriceStrings } = useMarketPriceAndFee(
    currencyForOptionalApi(inputCurrency),
    currencyForOptionalApi(outputCurrency),
  )

  const skip = !(inputCurrency && outputCurrency)

  const { trade } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_INPUT,
    parsedAmounts?.[CurrencyField.INPUT],
    currencyForOptionalApi(outputCurrency),
    RouterPreference.API,
  )

  const limitOrderTrade = useLimitOrderTrade({
    inputCurrency,
    parsedAmounts,
    outputAmount: parsedAmounts[CurrencyField.OUTPUT],
    trade,
    state,
    swapFee,
  })

  return {
    currencyBalances,
    parsedAmounts,
    parsedLimitPrice,
    limitOrderTrade,
    marketPrice,
    fee: swapFee,
    marketMidPriceStrings,
  }
}

function useLimitOrderTrade({
  state,
  trade,
  inputCurrency,
  parsedAmounts,
  outputAmount,
  swapFee,
}: {
  state: LimitState
  trade?: SubmittableTrade
  inputCurrency?: Currency | null
  parsedAmounts: { [field in CurrencyField]?: CurrencyAmount<Currency> }
  outputAmount?: CurrencyAmount<Currency>
  swapFee?: SwapFeeInfo
}) {
  const account = useAccount()
  const [wrapInfo, setWrapInfo] = useState<WrapInfo>()

  useEffect(() => {
    async function calculateWrapInfo() {
      if (!inputCurrency) {
        setWrapInfo(undefined)
        return
      }

      const [currencyIn, needsWrap] = inputCurrency.isNative
        ? [inputCurrency.wrapped, true]
        : [inputCurrency, false]
      const [gasUseEstimate, gasUseEstimateUSD] = isClassicTrade(trade)
        ? [trade.gasUseEstimate, trade.gasUseEstimateUSD]
        : [undefined, undefined]
      const usdCostPerGas = getUSDCostPerGas(gasUseEstimateUSD, gasUseEstimate)

      if (needsWrap) {
        const wrapInfo = await getWrapInfo(
          needsWrap,
          account.address,
          currencyIn.chainId,
          '1',
          usdCostPerGas,
        )
        setWrapInfo(wrapInfo)
      } else {
        setWrapInfo({ needsWrap: false })
      }
    }
    calculateWrapInfo()
  }, [account.address, inputCurrency, trade])

  const limitOrderTrade = useMemo(() => {
    if (
      !inputCurrency ||
      !parsedAmounts?.[CurrencyField.INPUT] ||
      !account.address ||
      !outputAmount ||
      !wrapInfo
    ) {
      return undefined
    }
    const amountIn = CurrencyAmount.fromRawAmount(
      inputCurrency.wrapped,
      parsedAmounts?.[CurrencyField.INPUT].quotient,
    )
    return new LimitOrderTrade({
      amountIn,
      amountOut: outputAmount,
      tradeType: TradeType.EXACT_INPUT,
      wrapInfo,
      approveInfo: { needsApprove: false },
      swapper: account.address,
      deadlineBufferSecs: expiryToDeadlineSeconds(state.expiry),
      swapFee,
    })
  }, [account.address, outputAmount, inputCurrency, parsedAmounts, state.expiry, wrapInfo, swapFee])

  return limitOrderTrade
}

function isNativeOrWrappedNative(currency: Currency) {
  return currency.isNative || nativeOnChain(currency.chainId).wrapped.equals(currency)
}

/** Same asset on chain (native ETH ↔ WETH are treated as equal for price orientation). */
function sameUnderlying(a: Currency, b: Currency): boolean {
  if (a.equals(b)) {
    return true
  }
  if (a.chainId !== b.chainId) {
    return false
  }
  return a.wrapped.equals(b.wrapped)
}

function priceWithCurrencies(
  p: Price<Currency, Currency>,
  base: Currency,
  quote: Currency,
): Price<Currency, Currency> {
  if (p.baseCurrency.equals(base) && p.quoteCurrency.equals(quote)) {
    return p
  }
  return new Price(base, quote, p.denominator, p.numerator)
}

function scale10(decimals: number): JSBI | undefined {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    return undefined
  }
  return JSBI.BigInt(`1${'0'.repeat(decimals)}`)
}

/**
 * 用 {@link LimitOrderMarketPriceFields}（来自 LIMIT_ORDER 顶层 `quote`）还原 SDK `Price`（每 1 单位 base 对应多少 quote）。
 * 若存在 `classicReferenceAmounts`，与嵌套 CLASSIC 使用相同 input/output raw 比例（限价参考市价与 CLASSIC 完全一致）。
 * 否则用 `limitPrice` 人类比例整数；`base` / `quote` 的 `Currency.decimals` 与限价表单一致，忽略 `fields.inputDecimals` / `fields.outputDecimals`。
 */
export function priceFromLimitOrderQuote(
  base: Currency,
  quote: Currency,
  fields: LimitOrderMarketPriceFields,
): Price<Currency, Currency> | undefined {
  const ref = fields.classicReferenceAmounts
  if (ref?.inputRaw && ref?.outputRaw) {
    try {
      const inRaw = JSBI.BigInt(ref.inputRaw)
      const outRaw = JSBI.BigInt(ref.outputRaw)
      if (JSBI.greaterThan(inRaw, JSBI.BigInt(0))) {
        return new Price(base, quote, inRaw, outRaw)
      }
    } catch {
      // fall through to limitPrice path
    }
  }

  let L: JSBI
  try {
    L = JSBI.BigInt(fields.limitPrice)
  } catch {
    return undefined
  }
  if (JSBI.equal(L, JSBI.BigInt(0))) {
    return undefined
  }
  const inputDecimals = base.decimals
  const outputDecimals = quote.decimals
  const denom = scale10(inputDecimals)
  const numerUnit = scale10(outputDecimals)
  if (denom === undefined || numerUnit === undefined) {
    return undefined
  }
  const numer = JSBI.multiply(L, numerUnit)
  return new Price(base, quote, denom, numer)
}

/**
 * 将任意 `Price` 对齐到 UI 期望的 (base, quote)（含 Native ↔ Wrapped）。
 * @internal 导出供单测；限价参考价仅在有 LIMIT_ORDER 且 `limitOrderQuote` 时使用。
 */
export function getOrientedPrice(
  mid: Price<Currency, Currency> | undefined,
  baseCurrency: Currency,
  quoteCurrency: Currency,
): Price<Currency, Currency> | undefined {
  if (!mid) {
    return undefined
  }

  const tryOrient = (
    p: Price<Currency, Currency>,
    wantBase: Currency,
    wantQuote: Currency,
  ): Price<Currency, Currency> | undefined => {
    if (sameUnderlying(p.baseCurrency, wantBase) && sameUnderlying(p.quoteCurrency, wantQuote)) {
      return priceWithCurrencies(p, wantBase, wantQuote)
    }
    return undefined
  }

  return tryOrient(mid, baseCurrency, quoteCurrency) ?? tryOrient(mid.invert(), baseCurrency, quoteCurrency)
}

/**
 * 限价页参考市价 + 手续费：市价仅来自 LIMIT_ORDER 的 `limitOrderQuote`；手续费仍读嵌套 CLASSIC `trade.swapFee`（与 `FeatureFlags.LimitsFees` 配合）。
 */
function useMarketPriceAndFee(
  inputCurrency: Currency | undefined,
  outputCurrency: Currency | undefined,
): {
  marketPrice?: Price<Currency, Currency>
  fee?: SwapFeeInfo
  marketMidPriceStrings?: { straight: string; inverted?: string }
} {
  const baseCurrencyAmount = useMemo(() => {
    if (!inputCurrency || !isUniverseChainId(inputCurrency.chainId))
    {
      return undefined
    }
    const nativeDecimals = getChainInfo(inputCurrency.chainId).nativeCurrency.decimals
    return CurrencyAmount.fromRawAmount(
      nativeOnChain(inputCurrency.chainId),
      JSBI.BigInt(10 ** nativeDecimals),
    )
  }, [inputCurrency])
  const skip = !(inputCurrency && outputCurrency && baseCurrencyAmount)
  const { trade: tradeA, limitOrderQuote: limitQuoteA } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_OUTPUT,
    baseCurrencyAmount,
    inputCurrency,
    RouterPreference.API,
    undefined,
    undefined,
    QuoteIntent.LimitMarketPrice,
  )

  const { trade: tradeB, limitOrderQuote: limitQuoteB } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_INPUT,
    baseCurrencyAmount,
    outputCurrency,
    RouterPreference.API,
    undefined,
    undefined,
    QuoteIntent.LimitMarketPrice,
  )

  const marketPrice: Price<Currency, Currency> | undefined = useMemo(() => {
    if (skip) {
      return undefined
    }

    const bridgeCurrency = nativeOnChain(inputCurrency.chainId)

    if (isNativeOrWrappedNative(inputCurrency)) {
      if (!limitQuoteB) {
        return undefined
      }
      return getOrientedPrice(
        priceFromLimitOrderQuote(bridgeCurrency, outputCurrency, limitQuoteB),
        inputCurrency,
        outputCurrency,
      )
    }

    if (isNativeOrWrappedNative(outputCurrency)) {
      if (!limitQuoteA) {
        return undefined
      }
      return getOrientedPrice(
        priceFromLimitOrderQuote(inputCurrency, bridgeCurrency, limitQuoteA),
        inputCurrency,
        outputCurrency,
      )
    }

    if (!limitQuoteA || !limitQuoteB) {
      return undefined
    }

    const midA = priceFromLimitOrderQuote(inputCurrency, bridgeCurrency, limitQuoteA)
    const midB = priceFromLimitOrderQuote(bridgeCurrency, outputCurrency, limitQuoteB)
    if (!midA || !midB) {
      return undefined
    }
    const priceA = getOrientedPrice(midA, inputCurrency, bridgeCurrency)
    const priceB = getOrientedPrice(midB, bridgeCurrency, outputCurrency)
    if (!priceA || !priceB) {
      return undefined
    }
    return priceA.multiply(priceB)
  }, [inputCurrency, outputCurrency, skip, limitQuoteA, limitQuoteB])

  const marketMidPriceStrings = useMemo(() => {
    if (skip) {
      return undefined
    }
    const pick = (q: LimitOrderMarketPriceFields | undefined) => {
      const s = q?.midPriceFormatted
      const inv = q?.midPriceFormattedInverted
      if (typeof s !== 'string' || s === '') {
        return undefined
      }
      return {
        straight: s,
        ...(typeof inv === 'string' && inv !== '' ? { inverted: inv } : {}),
      }
    }
    if (isNativeOrWrappedNative(inputCurrency)) {
      return pick(limitQuoteB)
    }
    if (isNativeOrWrappedNative(outputCurrency)) {
      return pick(limitQuoteA)
    }
    return undefined
  }, [skip, inputCurrency, outputCurrency, limitQuoteA, limitQuoteB])

  const feesEnabled = useFeatureFlag(FeatureFlags.LimitsFees)
  const fee = useMemo(() => {
    if (!marketPrice || !inputCurrency || !outputCurrency || !feesEnabled) {
      return undefined
    }

    if (isNativeOrWrappedNative(inputCurrency)) {
      if (
        !tradeB?.outputAmount.currency ||
        !outputCurrency ||
        !sameUnderlying(tradeB.outputAmount.currency, outputCurrency) ||
        !isClassicTrade(tradeB)
      ) {
        return undefined
      }

      return tradeB.swapFee
    }

    if (isNativeOrWrappedNative(outputCurrency)) {
      if (
        !tradeA?.inputAmount.currency ||
        !inputCurrency ||
        !sameUnderlying(tradeA.inputAmount.currency, inputCurrency) ||
        !isClassicTrade(tradeA)
      ) {
        return undefined
      }

      return tradeA.swapFee
    }

    if (!tradeA || !tradeB) {
      return undefined
    }

    // This currency pair is only eligible for fees iff both tradeA and tradeB are eligible for fees
    const canTakeFees =
      tradeA.swapFee?.percent.greaterThan(0) && tradeB.swapFee?.percent.greaterThan(0)
    return canTakeFees ? tradeB.swapFee : undefined
  }, [inputCurrency, outputCurrency, marketPrice, tradeA, tradeB, feesEnabled])

  return useMemo(
    () => ({ marketPrice, fee, marketMidPriceStrings }),
    [marketPrice, fee, marketMidPriceStrings],
  )
}
