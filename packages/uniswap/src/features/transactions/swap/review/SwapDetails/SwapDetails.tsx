import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Flex, Text } from 'ui/src'
import { Warning } from 'uniswap/src/components/modals/WarningModal/types'
import { TransactionFailureReason } from 'uniswap/src/data/tradingApi/__generated__'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { GasFeeResult } from 'uniswap/src/features/gas/types'
import { TransactionDetails } from 'uniswap/src/features/transactions/TransactionDetails/TransactionDetails'
import {
  FeeOnTransferFeeGroupProps,
  TokenWarningProps,
} from 'uniswap/src/features/transactions/TransactionDetails/types'
import { usePriceUXEnabled } from 'uniswap/src/features/transactions/swap/hooks/usePriceUXEnabled'
import { useV4SwapEnabled } from 'uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled'
import { AcrossRoutingInfo } from 'uniswap/src/features/transactions/swap/modals/AcrossRoutingInfo'
import { EstimatedTime } from 'uniswap/src/features/transactions/swap/review/EstimatedTime'
import { MaxSlippageRow } from 'uniswap/src/features/transactions/swap/review/MaxSlippageRow/MaxSlippageRow'
import { AcceptNewQuoteRow } from 'uniswap/src/features/transactions/swap/review/SwapDetails/AcceptNewQuoteRow'
import { HeightAnimatorWrapper } from 'uniswap/src/features/transactions/swap/review/SwapDetails/HeightAnimatorWrapper'
import { PriceImpactRow } from 'uniswap/src/features/transactions/swap/review/SwapDetails/PriceImpactRow'
import { SwapRateRatio } from 'uniswap/src/features/transactions/swap/review/SwapRateRatio'
import { RoutingInfo } from 'uniswap/src/features/transactions/swap/review/modals/RoutingInfo'
import { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import { UniswapXGasBreakdown } from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'
import { IndicativeTrade, Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import { getSwapFeeUsdFromDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/utils/getSwapFeeUsd'
import { isBridge } from 'uniswap/src/features/transactions/swap/utils/routing'
import { CurrencyField } from 'uniswap/src/types/currency'

interface SwapDetailsProps {
  acceptedDerivedSwapInfo: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>
  autoSlippageTolerance?: number
  customSlippageTolerance?: number
  derivedSwapInfo: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>
  feeOnTransferProps?: FeeOnTransferFeeGroupProps
  tokenWarningProps: TokenWarningProps
  tokenWarningChecked?: boolean
  gasFallbackUsed?: boolean
  gasFee: GasFeeResult
  uniswapXGasBreakdown?: UniswapXGasBreakdown
  newTradeRequiresAcceptance: boolean
  warning?: Warning
  onAcceptTrade: () => void
  onShowWarning?: () => void
  setTokenWarningChecked?: (checked: boolean) => void
  txSimulationErrors?: TransactionFailureReason[]
}

type SwapDetailsTradeView = {
  trade: Trade | IndicativeTrade
  acceptedTrade: Trade | IndicativeTrade
  isBridgeTrade: boolean
  swapFeeSource: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>
  /** Full trade only — same nullability as `TradeWithStatus.trade`. */
  bridgeTradeForEstimate: Trade | null
}

/**
 * Resolve display trades for review.
 * Full trades carry `routing` (see routing.ts); IndicativeTrade does not — only full trades
 * go into `isBridge` / estimated fill time. Fall back to accepted quote during Interface
 * review teardown when onSuccess clears amounts while the modal exit animation is mounted.
 */
function resolveSwapDetailsTradeView(
  derivedSwapInfo: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>,
  acceptedDerivedSwapInfo: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>,
): SwapDetailsTradeView | null {
  const liveFullTrade = derivedSwapInfo.trade.trade
  const acceptedFullTrade = acceptedDerivedSwapInfo.trade.trade
  const acceptedTrade = acceptedFullTrade ?? acceptedDerivedSwapInfo.trade.indicativeTrade
  const trade =
    liveFullTrade ??
    derivedSwapInfo.trade.indicativeTrade ??
    acceptedFullTrade ??
    acceptedDerivedSwapInfo.trade.indicativeTrade

  if (!trade || !acceptedTrade) {
    return null
  }

  return {
    trade,
    acceptedTrade,
    isBridgeTrade: Boolean(
      (liveFullTrade && isBridge(liveFullTrade)) ||
        (!liveFullTrade && acceptedFullTrade && isBridge(acceptedFullTrade)),
    ),
    swapFeeSource: liveFullTrade ? derivedSwapInfo : acceptedDerivedSwapInfo,
    bridgeTradeForEstimate: liveFullTrade ?? acceptedFullTrade,
  }
}

function SwapDetailsRows({
  trade,
  acceptedDerivedSwapInfo,
  autoSlippageTolerance,
  customSlippageTolerance,
  gasFee,
  isBridgeTrade,
  estimatedBridgingTime,
  v4SwapEnabled,
  priceUxEnabled,
  chainId,
}: {
  trade: Trade | IndicativeTrade
  acceptedDerivedSwapInfo: DerivedSwapInfo<CurrencyInfo, CurrencyInfo>
  autoSlippageTolerance?: number
  customSlippageTolerance?: number
  gasFee: GasFeeResult
  isBridgeTrade: boolean
  estimatedBridgingTime: number | undefined
  v4SwapEnabled: boolean
  priceUxEnabled: boolean
  chainId: number
}): JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      <Flex row alignItems="center" justifyContent="space-between">
        <Text color="$neutral2" variant="body3">
          {t('swap.details.rate')}
        </Text>
        <SwapRateRatio trade={trade} justifyContent="flex-end" />
      </Flex>
      {isBridgeTrade && <EstimatedTime visibleIfLong={false} timeMs={estimatedBridgingTime} />}
      {isBridgeTrade && <AcrossRoutingInfo />}
      {!isBridgeTrade && (
        <MaxSlippageRow
          acceptedDerivedSwapInfo={acceptedDerivedSwapInfo}
          autoSlippageTolerance={autoSlippageTolerance}
          customSlippageTolerance={customSlippageTolerance}
        />
      )}
      {!isBridgeTrade && v4SwapEnabled && <RoutingInfo gasFee={gasFee} chainId={chainId} />}
      {!priceUxEnabled && <PriceImpactRow derivedSwapInfo={acceptedDerivedSwapInfo} />}
    </>
  )
}

export function SwapDetails({
  acceptedDerivedSwapInfo,
  autoSlippageTolerance,
  customSlippageTolerance,
  derivedSwapInfo,
  feeOnTransferProps,
  tokenWarningProps,
  tokenWarningChecked,
  gasFee,
  uniswapXGasBreakdown,
  newTradeRequiresAcceptance,
  warning,
  onAcceptTrade,
  onShowWarning,
  setTokenWarningChecked,
  txSimulationErrors,
}: SwapDetailsProps): JSX.Element | null {
  const v4SwapEnabled = useV4SwapEnabled(derivedSwapInfo.chainId)
  const priceUxEnabled = usePriceUXEnabled()
  const tradeView = resolveSwapDetailsTradeView(derivedSwapInfo, acceptedDerivedSwapInfo)

  const estimatedBridgingTime = useMemo(() => {
    const bridgeTrade = tradeView?.bridgeTradeForEstimate
    if (!bridgeTrade || !isBridge(bridgeTrade)) {
      return undefined
    }
    return bridgeTrade.quote.quote.estimatedFillTimeMs
  }, [tradeView?.bridgeTradeForEstimate])

  if (!tradeView) {
    // Safe no-op while review unmounts after submit — do not throw into App ErrorBoundary.
    return null
  }

  const { trade, acceptedTrade, isBridgeTrade, swapFeeSource } = tradeView
  const swapFeeUsd = getSwapFeeUsdFromDerivedSwapInfo(swapFeeSource)

  return (
    <HeightAnimatorWrapper>
      <TransactionDetails
        isSwap
        banner={
          newTradeRequiresAcceptance && (
            <AcceptNewQuoteRow
              acceptedDerivedSwapInfo={acceptedDerivedSwapInfo}
              derivedSwapInfo={derivedSwapInfo}
              onAcceptTrade={onAcceptTrade}
            />
          )
        }
        chainId={acceptedTrade.inputAmount.currency.chainId}
        feeOnTransferProps={feeOnTransferProps}
        tokenWarningProps={tokenWarningProps}
        tokenWarningChecked={tokenWarningChecked}
        setTokenWarningChecked={setTokenWarningChecked}
        gasFee={gasFee}
        swapFee={acceptedTrade.swapFee}
        swapFeeUsd={swapFeeUsd}
        indicative={acceptedTrade.indicative}
        outputCurrency={acceptedTrade.outputAmount.currency}
        showExpandedChildren={!!customSlippageTolerance}
        showWarning={warning && !newTradeRequiresAcceptance}
        transactionUSDValue={
          derivedSwapInfo.currencyAmountsUSDValue[CurrencyField.OUTPUT] ??
          acceptedDerivedSwapInfo.currencyAmountsUSDValue[CurrencyField.OUTPUT]
        }
        uniswapXGasBreakdown={uniswapXGasBreakdown}
        warning={warning}
        estimatedBridgingTime={estimatedBridgingTime}
        isBridgeTrade={isBridgeTrade}
        txSimulationErrors={txSimulationErrors}
        amountUserWillReceive={
          derivedSwapInfo.outputAmountUserWillReceive ??
          acceptedDerivedSwapInfo.outputAmountUserWillReceive ??
          undefined
        }
        onShowWarning={onShowWarning}
      >
        <SwapDetailsRows
          trade={trade}
          acceptedDerivedSwapInfo={acceptedDerivedSwapInfo}
          autoSlippageTolerance={autoSlippageTolerance}
          customSlippageTolerance={customSlippageTolerance}
          gasFee={gasFee}
          isBridgeTrade={isBridgeTrade}
          estimatedBridgingTime={estimatedBridgingTime}
          v4SwapEnabled={v4SwapEnabled}
          priceUxEnabled={priceUxEnabled}
          chainId={acceptedTrade.inputAmount.currency.chainId}
        />
      </TransactionDetails>
    </HeightAnimatorWrapper>
  )
}
