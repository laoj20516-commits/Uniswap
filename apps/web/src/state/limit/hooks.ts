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
  LimitOrderTrade,
  RouterPreference,
  SubmittableTrade,
  SwapFeeInfo,
  WrapInfo,
} from 'state/routing/types'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { getUSDCostPerGas, isClassicTrade } from 'state/routing/utils'
import { useSwapAndLimitContext } from 'state/swap/useSwapContext'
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
  marketPrice?: Price<Currency, Currency>
  /**
   * Same {@link SwapFeeInfo} as `limitOrderTrade.swapFee` and Classic routing quotes: from
   * `useMarketPriceAndFee` → spot-route `trade.swapFee`, mapped from URA quote
   * `portionBips` / `portionAmount` / `portionRecipient` via `getSwapFee` in `state/routing/utils.ts`.
   * UI (main form + confirm modal) should treat this as the canonical fee for display; backend
   * contract matches Trading API quote portion fields (see `SwapFeeInfo` JSDoc).
   */
  fee?: SwapFeeInfo
}

function isStablecoin(currency?: Currency): boolean {
  return (
    currency !== undefined &&
    isUniverseChainId(currency.chainId) &&
    getChainInfo(currency.chainId).stablecoins.some((stablecoin) => stablecoin.equals(currency))
  )
}

function isEthOrBtc(currency?: Currency): boolean {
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
  inputCurrency?: Currency,
  outputCurrency?: Currency,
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
      parsedInputAmount = tryParseCurrencyAmount(inputAmount, inputCurrency)
      parsedOutputAmount = !limitPrice
        ? tryParseCurrencyAmount(outputAmount, outputCurrency)
        : parsedInputAmount && limitPrice.quote(parsedInputAmount)
    } else {
      parsedOutputAmount = tryParseCurrencyAmount(outputAmount, outputCurrency)
      parsedInputAmount = !limitPrice
        ? tryParseCurrencyAmount(inputAmount, inputCurrency)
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

  const { marketPrice, fee: swapFee } = useMarketPriceAndFee(inputCurrency, outputCurrency)

  const skip = !(inputCurrency && outputCurrency)

  const { trade } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_INPUT,
    parsedAmounts?.[CurrencyField.INPUT],
    outputCurrency,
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
  inputCurrency?: Currency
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

/**
 * Limit 页 market price：将 Classic 的 executionPrice 对齐为「baseCurrency（通常为 input） / quoteCurrency（通常为 output）」。
 * 路由 API 返回的 Trade 方向固定为 input→output；若 UI 需要的标价方向相反则 invert。
 * @internal Exported for unit tests (regression: avoid wrong magnitude when reusing midPrice/route orientation).
 */
export function getOrientedExecutionPrice(
  trade: SubmittableTrade | undefined,
  baseCurrency: Currency,
  quoteCurrency: Currency,
): Price<Currency, Currency> | undefined {
  if (!trade || !isClassicTrade(trade)) {
    return undefined
  }

  const executionPrice = trade.executionPrice
  if (executionPrice.baseCurrency.equals(baseCurrency) && executionPrice.quoteCurrency.equals(quoteCurrency)) {
    return executionPrice
  }
  if (executionPrice.baseCurrency.equals(quoteCurrency) && executionPrice.quoteCurrency.equals(baseCurrency)) {
    return executionPrice.invert()
  }
  return undefined
}

/**
 * Spot market price + optional swap fee for the input/output pair, for limit pricing and fee UI.
 * `fee` is taken from Classic route `trade.swapFee` (same `portion*` → `SwapFeeInfo` mapping as
 * elsewhere in routing). When `FeatureFlags.LimitsFees` is off, fee is always `undefined`.
 */
function useMarketPriceAndFee(
  inputCurrency: Currency | undefined,
  outputCurrency: Currency | undefined,
): { marketPrice?: Price<Currency, Currency>; fee?: SwapFeeInfo } {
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
  const { trade: tradeA } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_OUTPUT,
    baseCurrencyAmount,
    inputCurrency,
    RouterPreference.API,
  )

  const { trade: tradeB } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_INPUT,
    baseCurrencyAmount,
    outputCurrency,
    RouterPreference.API,
  )

  const marketPrice: Price<Currency, Currency> | undefined = useMemo(() => {
    if (skip) {
      return undefined
    }

    // if one of the currencies is ETH or WETH, just use the spot price from one of the Trade objects
    if (isNativeOrWrappedNative(inputCurrency)) {
      if (!tradeB?.outputAmount.currency.equals(outputCurrency)) {
        return undefined
      }
      return getOrientedExecutionPrice(tradeB, inputCurrency, outputCurrency)
    }

    // same thing but for output currency being ETH or WETH
    if (isNativeOrWrappedNative(outputCurrency)) {
      if (!tradeA?.inputAmount.currency.equals(inputCurrency)) {
        return undefined
      }
      return getOrientedExecutionPrice(tradeA, inputCurrency, outputCurrency)
    }

    // trade objects are still loading
    if (
      !tradeA?.inputAmount.currency.equals(inputCurrency) ||
      !tradeB?.outputAmount.currency.equals(outputCurrency)
    ) {
      return undefined
    }

    if (!tradeA || !tradeB) {
      return undefined
    }

    const bridgeCurrency = nativeOnChain(inputCurrency.chainId)
    const priceA = getOrientedExecutionPrice(tradeA, inputCurrency, bridgeCurrency)
    const priceB = getOrientedExecutionPrice(tradeB, bridgeCurrency, outputCurrency)
    if (!priceA || !priceB) {
      return undefined
    }

    // Combine spot prices of A -> ETH and ETH -> B to get a price for A -> B
    return priceA.multiply(priceB)
  }, [inputCurrency, outputCurrency, skip, tradeA, tradeB])

  const feesEnabled = useFeatureFlag(FeatureFlags.LimitsFees)
  const fee = useMemo(() => {
    if (!marketPrice || !inputCurrency || !outputCurrency || !feesEnabled) {
      return undefined
    }

    if (isNativeOrWrappedNative(inputCurrency)) {
      if (!tradeB?.outputAmount.currency.equals(outputCurrency) || !isClassicTrade(tradeB)) {
        return undefined
      }

      return tradeB.swapFee
    }

    if (isNativeOrWrappedNative(outputCurrency)) {
      if (!tradeA?.inputAmount.currency.equals(inputCurrency) || !isClassicTrade(tradeA)) {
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

  return useMemo(() => ({ marketPrice, fee }), [marketPrice, fee])
}
