import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import type { ApprovalAction } from 'uniswap/src/features/transactions/swap/types/trade'
import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import type { Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { CurrencyField } from 'uniswap/src/types/currency'
import type { SwapTxAndGasInfoParameters } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxAndGasInfoService'

/**
 * Stable key segment for React Query — avoids passing whole `derivedSwapInfo` when a trade exists.
 * Tradeless flows key off wrap + currency ids + amounts only.
 */
export type SwapTxGasQueryKeySegment =
  | {
      kind: 'withTrade'
      requestId: string
      routing: Routing
      approvalAction: ApprovalAction
    }
  | {
      kind: 'tradeless'
      wrapType: WrapType
      inputCurrencyId?: string
      outputCurrencyId?: string
      inputAmount?: string
      outputAmount?: string
    }

export function getSwapTxAndGasInfoQueryKeySegment(
  params: SwapTxAndGasInfoParameters<Trade | undefined>,
): SwapTxGasQueryKeySegment {
  const { trade, derivedSwapInfo, approvalTxInfo } = params

  if (!trade) {
    const { input, output } = derivedSwapInfo.currencies
    const amounts = derivedSwapInfo.currencyAmounts
    return {
      kind: 'tradeless',
      wrapType: derivedSwapInfo.wrapType,
      inputCurrencyId: input?.currencyId,
      outputCurrencyId: output?.currencyId,
      inputAmount: amounts[CurrencyField.INPUT]?.toExact(),
      outputAmount: amounts[CurrencyField.OUTPUT]?.toExact(),
    }
  }

  return {
    kind: 'withTrade',
    requestId: trade.quote.requestId,
    routing: trade.routing,
    approvalAction: approvalTxInfo.tokenApprovalInfo.action,
  }
}

/** @internal tests — compare tradeless key inputs without full DerivedSwapInfo */
export function getTradelessQueryKeySegmentFromDerived(
  derivedSwapInfo: DerivedSwapInfo,
): Omit<Extract<SwapTxGasQueryKeySegment, { kind: 'tradeless' }>, 'kind'> {
  const { input, output } = derivedSwapInfo.currencies
  const amounts = derivedSwapInfo.currencyAmounts
  return {
    wrapType: derivedSwapInfo.wrapType,
    inputCurrencyId: input?.currencyId,
    outputCurrencyId: output?.currencyId,
    inputAmount: amounts[CurrencyField.INPUT]?.toExact(),
    outputAmount: amounts[CurrencyField.OUTPUT]?.toExact(),
  }
}
