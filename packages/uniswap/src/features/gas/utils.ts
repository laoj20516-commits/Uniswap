import { Currency, CurrencyAmount, NativeCurrency } from '@uniswap/sdk-core'
import { BigNumber } from 'ethers/lib/ethers'
import JSBI from 'jsbi'
import { GasEstimate } from 'uniswap/src/data/tradingApi/types'
import { areEqualGasStrategies, GasFeeResult } from 'uniswap/src/features/gas/types'
import {
  DynamicConfigs,
  GasStrategies,
  GasStrategyType,
  GasStrategyWithConditions,
} from 'uniswap/src/features/gating/configs'
import { getStatsigClient } from 'uniswap/src/features/gating/sdk/statsig'
import { getCurrencyAmount, ValueType } from 'uniswap/src/features/tokens/getCurrencyAmount'

// Type alias for global types
type Maybe<T> = T | null | undefined

export function applyNativeTokenPercentageBuffer(
  currencyAmount: Maybe<CurrencyAmount<Currency>>,
  nativeTokenPercentageBuffer: number,
): Maybe<CurrencyAmount<Currency>> {
  if (!currencyAmount) {
    return undefined
  }

  if (!currencyAmount.currency.isNative) {
    return currencyAmount
  }

  // Calculate the remaining percentage (e.g., for 10% reduction, multiply by 0.9)
  const remainingPercentage = JSBI.subtract(
    JSBI.BigInt(10000),
    JSBI.BigInt(Math.floor(nativeTokenPercentageBuffer * 100)),
  )

  // currencyAmount is 1 ETH (1000000000000000000 wei)
  const totalAmount = currencyAmount.quotient
  // remainingAmount is remainingPercentage * totalAmount
  // or for 10% reduction, it's 900000000000000000 wei
  const remainingAmount = JSBI.divide(
    JSBI.multiply(totalAmount, remainingPercentage),
    JSBI.BigInt(10000),
  )

  return getCurrencyAmount({
    value: remainingAmount.toString(),
    valueType: ValueType.Raw,
    currency: currencyAmount.currency,
  })
}

function getNativeCurrencyTotalSpend(
  value?: CurrencyAmount<NativeCurrency>,
  gasFee?: string,
  nativeCurrency?: NativeCurrency,
): Maybe<CurrencyAmount<NativeCurrency>> {
  if (!gasFee || !nativeCurrency) {
    return value
  }

  const gasFeeAmount = getCurrencyAmount({
    value: gasFee,
    valueType: ValueType.Raw,
    currency: nativeCurrency,
  })

  return value && gasFeeAmount ? gasFeeAmount.add(value) : gasFeeAmount
}

export function hasSufficientFundsIncludingGas(params: {
  transactionAmount?: CurrencyAmount<NativeCurrency>
  gasFee?: string
  nativeCurrencyBalance?: CurrencyAmount<NativeCurrency>
}): boolean {
  const { transactionAmount, gasFee, nativeCurrencyBalance } = params
  const totalSpend = getNativeCurrencyTotalSpend(
    transactionAmount,
    gasFee,
    nativeCurrencyBalance?.currency,
  )
  return !totalSpend || !nativeCurrencyBalance?.lessThan(totalSpend)
}

// Function to find the name of a gas strategy based on the GasEstimate
export function findLocalGasStrategy(
  gasEstimate: GasEstimate,
  type: GasStrategyType,
): GasStrategyWithConditions | undefined {
  const gasStrategies = getStatsigClient().getDynamicConfig(DynamicConfigs.GasStrategies)
    .value as GasStrategies
  return gasStrategies.strategies.find(
    (s) => s.conditions.types === type && areEqualGasStrategies(s.strategy, gasEstimate.strategy),
  )
}

/** Aggregate sequential per-tx estimates for network-cost display and “all ready” gating. */
export function combineSequentialGasFeeResults(results: GasFeeResult[]): GasFeeResult {
  if (results.length === 0) {
    return { isLoading: false, error: null }
  }

  const isLoading = results.some((r) => r.isLoading)
  const firstError = results.map((r) => r.error).find(Boolean) ?? null
  const allReady =
    !isLoading && !firstError && results.every((r) => r.params != null && r.value != null)

  let totalValue: BigNumber | undefined
  if (allReady) {
    totalValue = BigNumber.from(0)
    for (const r of results) {
      const v = r.value
      if (v != null) {
        totalValue = totalValue.add(v)
      }
    }
  }

  const allHaveDisplay = allReady && results.every((r) => r.displayValue != null)
  let totalDisplay: BigNumber | undefined
  if (allHaveDisplay) {
    totalDisplay = BigNumber.from(0)
    for (const r of results) {
      const d = r.displayValue
      if (d != null) {
        totalDisplay = totalDisplay.add(d)
      }
    }
  }

  return {
    value: totalValue?.toString(),
    displayValue: totalDisplay?.toString(),
    isLoading,
    error: firstError,
    params: undefined,
    gasEstimates: undefined,
  }
}
