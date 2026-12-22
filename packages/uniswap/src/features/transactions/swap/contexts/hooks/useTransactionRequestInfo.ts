import { useEffect, useMemo, useRef } from 'react'
import { useTradingApiSwapQuery } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwapQuery'
import { omitTradeSettingsDeadlineForQueryKey } from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { AccountMeta } from 'uniswap/src/features/accounts/types'
import { useTransactionGasFee } from 'uniswap/src/features/gas/hooks'
import { DynamicConfigs, SwapConfigKey } from 'uniswap/src/features/gating/configs'
import { useDynamicConfigValue } from 'uniswap/src/features/gating/hooks'
import { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'
import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { usePermit2SignatureWithData } from 'uniswap/src/features/transactions/swap/contexts/hooks/usePermit2Signature'
import type { ApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import { useWrapTransactionRequest } from 'uniswap/src/features/transactions/swap/contexts/hooks/useWrapTransactionRequest'
import {
  FALLBACK_SWAP_REQUEST_POLL_INTERVAL_MS,
  getWrapFallbackFeeWeiEstimate,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/constants'
import { processUniswapXResponse } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/uniswapx/utils'
import { useSwapTxGasExecutionConfigForChain } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/useSwapTxGasExecutionConfig'
import {
  TransactionRequestInfo,
  createLogSwapRequestErrors,
  createPrepareSwapRequestParams,
  createProcessSwapResponse,
  getBridgeOrClassicQuoteResponse,
  getIsWrapApplicable,
  getShouldSkipSwapRequest,
  processWrapResponse,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/utils'
import { buildSwapAlreadyApprovedE2eContext } from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import { getQuotePermitSignature } from 'uniswap/src/features/transactions/swap/utils/quotePermitSignature'
import { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import { isKnownPermissionedTokenAddress } from 'uniswap/src/data/permissionedTokens/registry'
import { getTokenAddressForApi } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { ApprovalAction } from 'uniswap/src/features/transactions/swap/types/trade'
import { isUniswapX } from 'uniswap/src/features/transactions/swap/utils/routing'
import { isInterface } from 'utilities/src/platform'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

export function useWrapTransactionRequestInfo({
  derivedSwapInfo,
  account,
}: {
  derivedSwapInfo: DerivedSwapInfo
  account?: AccountMeta
}): TransactionRequestInfo {
  const wrapTxRequest = useWrapTransactionRequest(derivedSwapInfo, account)
  const wrapFallbackFeeWei = useMemo(
    () => getWrapFallbackFeeWeiEstimate(derivedSwapInfo.chainId),
    [derivedSwapInfo.chainId],
  )
  const gasFeeResult = useTransactionGasFee(
    wrapTxRequest,
    !getIsWrapApplicable({ derivedSwapInfo }),
    undefined,
    wrapFallbackFeeWei,
  ) // Skip Gas Fee API call on transactions that don't need wrapping

  const result = useMemo(
    () => processWrapResponse({ gasFeeResult, wrapTxRequest }),
    [gasFeeResult, wrapTxRequest],
  )

  const cachedGasFeeResultRef = useRef(gasFeeResult)
  if (gasFeeResult.value) {
    cachedGasFeeResultRef.current = gasFeeResult
  }

  // Wrap gas cost should not change significantly between trades, so we can use the last value if current is unavailable.
  const resultWithCaching = useMemo(() => {
    const value = result.gasFeeResult.value ?? cachedGasFeeResultRef.current.value
    const displayValue =
      result.gasFeeResult.displayValue ?? cachedGasFeeResultRef.current.displayValue

    const gasFeeResultWithCaching = {
      ...result.gasFeeResult,
      value,
      displayValue,
    }

    return { ...result, gasFeeResult: gasFeeResultWithCaching }
  }, [result])

  return resultWithCaching
}

export function useSwapTransactionRequestInfo({
  derivedSwapInfo,
  approvalTxInfo,
}: {
  derivedSwapInfo: DerivedSwapInfo
  approvalTxInfo: ApprovalTxInfo
}): TransactionRequestInfo {
  const trace = useTrace()
  const swapTxGasExecutionConfig = useSwapTxGasExecutionConfigForChain(derivedSwapInfo.chainId)
  const { activeGasStrategy, shadowGasStrategies, v4SwapEnabled, getCanBatchTransactions } =
    swapTxGasExecutionConfig
  const transactionSettings = useTransactionSettingsContext()

  const { tokenApprovalInfo, noApprovalRequiredFromApi, approvalBatchedWithSwap } = approvalTxInfo

  const permitData = derivedSwapInfo.trade.trade?.quote?.permitData
  // On interface, we do not fetch signature until after swap is clicked, as it requires user interaction —
  // unless `/v1/quote` already returned a connect-flow `permitSignature` for the same permitData.
  const quotePermitSignature = getQuotePermitSignature(derivedSwapInfo.trade.trade?.quote)
  const signatureInfo = usePermit2SignatureWithData({
    permitData,
    skip: isInterface && !quotePermitSignature,
  })
  const effectivePermitSignature = quotePermitSignature ?? signatureInfo.signature

  const swapQuoteResponse = getBridgeOrClassicQuoteResponse({
    quote: derivedSwapInfo.trade.trade?.quote,
  })
  const swapQuote = swapQuoteResponse?.quote

  const isPermissionedSwap = useMemo(() => {
    const chainId = derivedSwapInfo.chainId
    const inputAddress = getTokenAddressForApi(derivedSwapInfo.currencies.input?.currency)
    const outputAddress = getTokenAddressForApi(derivedSwapInfo.currencies.output?.currency)
    return (
      isKnownPermissionedTokenAddress(chainId, inputAddress) ||
      isKnownPermissionedTokenAddress(chainId, outputAddress)
    )
  }, [
    derivedSwapInfo.chainId,
    derivedSwapInfo.currencies.input?.currency,
    derivedSwapInfo.currencies.output?.currency,
  ])

  const prepareSwapRequestParams = useMemo(
    () =>
      createPrepareSwapRequestParams({
        activeGasStrategy,
        shadowGasStrategies,
        v4SwapEnabled,
        isPermissionedToken: isPermissionedSwap,
      }),
    [activeGasStrategy, shadowGasStrategies, v4SwapEnabled, isPermissionedSwap],
  )

  const alreadyApprovedForSwap = useMemo(() => {
    if (!swapQuoteResponse) {
      return false
    }
    return (
      !swapQuoteResponse.permitTransaction &&
      tokenApprovalInfo.action === ApprovalAction.None &&
      (noApprovalRequiredFromApi || approvalBatchedWithSwap)
    )
  }, [
    approvalBatchedWithSwap,
    noApprovalRequiredFromApi,
    swapQuoteResponse,
    tokenApprovalInfo.action,
  ])

  const swapRequestParams = useMemo(() => {
    if (!swapQuoteResponse) {
      return undefined
    }

    const prepared = prepareSwapRequestParams({
      swapQuoteResponse,
      signature: effectivePermitSignature,
      transactionSettings,
      alreadyApproved: alreadyApprovedForSwap,
    })
    // Absolute unix `deadline` is applied in useTradingApiSwapQuery queryFn from
    // `deadlineMinutes`. Drop it here so rememos from Date.now() never thrash params.
    return omitTradeSettingsDeadlineForQueryKey(prepared as Record<string, unknown>) as typeof prepared
  }, [
    alreadyApprovedForSwap,
    prepareSwapRequestParams,
    swapQuoteResponse,
    effectivePermitSignature,
    transactionSettings,
  ])

  const lastAlreadyApprovedDiagKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!swapQuoteResponse || !approvalTxInfo.approvalCheckSettled) {
      return
    }
    const diagKey = `${alreadyApprovedForSwap}:${tokenApprovalInfo.action}:${noApprovalRequiredFromApi}:${approvalBatchedWithSwap}`
    if (lastAlreadyApprovedDiagKeyRef.current === diagKey) {
      return
    }
    lastAlreadyApprovedDiagKeyRef.current = diagKey
    recordSwapE2eDiagnostic(
      'useTransactionRequestInfo.alreadyApproved',
      buildSwapAlreadyApprovedE2eContext({
        alreadyApproved: alreadyApprovedForSwap,
        action: tokenApprovalInfo.action,
        noApprovalRequiredFromApi,
        approvalBatchedWithSwap,
        approvalCheckSettled: approvalTxInfo.approvalCheckSettled,
        hasPermitTransaction: Boolean(swapQuoteResponse.permitTransaction),
        quoteRequestId: swapQuoteResponse.requestId,
      }),
    )
  }, [
    alreadyApprovedForSwap,
    approvalBatchedWithSwap,
    approvalTxInfo.approvalCheckSettled,
    noApprovalRequiredFromApi,
    swapQuoteResponse,
    tokenApprovalInfo.action,
  ])

  const batchingCapability = getCanBatchTransactions?.(derivedSwapInfo.chainId)
  const canBatchTransactions = batchingCapability === true
  const isBatchingCapabilityPending = batchingCapability === undefined
  const permitsDontNeedSignature = canBatchTransactions
  const swapDelegationAddress = useSwapDelegationAddress()
  const shouldSkipSwapRequest =
    (isBatchingCapabilityPending && !swapDelegationAddress) ||
    getShouldSkipSwapRequest({
      derivedSwapInfo,
      tokenApprovalInfo,
      signature: effectivePermitSignature,
      permitsDontNeedSignature,
      approvalCheckSettled: approvalTxInfo.approvalCheckSettled,
    })

  const tradingApiSwapRequestMs = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.TradingApiSwapRequestMs,
    FALLBACK_SWAP_REQUEST_POLL_INTERVAL_MS,
  )

  const {
    data,
    error,
    isLoading: isSwapLoading,
  } = useTradingApiSwapQuery(
    {
      params: shouldSkipSwapRequest ? undefined : swapRequestParams,
      deadlineMinutes: transactionSettings.customDeadline,
      refetchInterval: tradingApiSwapRequestMs,
      staleTime: tradingApiSwapRequestMs,
      // We add a small buffer in case connection is too slow
      immediateGcTime: tradingApiSwapRequestMs + ONE_SECOND_MS * 5,
    },
    { canBatchTransactions },
  )

  const processSwapResponse = useMemo(
    () => createProcessSwapResponse({ activeGasStrategy }),
    [activeGasStrategy],
  )

  const result = useMemo(
    () =>
      processSwapResponse({
        response: data,
        error,
        swapQuote,
        isSwapLoading,
        permitData,
        swapRequestParams,
        isRevokeNeeded: tokenApprovalInfo?.action === ApprovalAction.RevokeAndPermit2Approve,
        permitsDontNeedSignature,
        atomicBatch: Boolean(canBatchTransactions && data),
      }),
    [
      data,
      error,
      isSwapLoading,
      permitData,
      swapQuote,
      swapRequestParams,
      tokenApprovalInfo?.action,
      permitsDontNeedSignature,
      processSwapResponse,
      canBatchTransactions,
    ],
  )

  // Only log analytics events once per request
  const previousRequestIdRef = useRef(swapQuoteResponse?.requestId)
  const logSwapRequestErrors = useMemo(() => createLogSwapRequestErrors({ trace }), [trace])

  useEffect(() => {
    logSwapRequestErrors({
      txRequest: result.txRequests?.[0],
      gasFeeResult: result.gasFeeResult,
      derivedSwapInfo,
      transactionSettings,
      previousRequestId: previousRequestIdRef.current,
    })

    if (swapQuoteResponse) {
      previousRequestIdRef.current = swapQuoteResponse.requestId
    }
  }, [logSwapRequestErrors, result, derivedSwapInfo, transactionSettings, swapQuoteResponse])

  return result
}

function useUniswapXTransactionRequestInfo({
  derivedSwapInfo,
}: {
  derivedSwapInfo: DerivedSwapInfo
}): TransactionRequestInfo {
  const permitData = derivedSwapInfo.trade.trade?.quote?.permitData

  return useMemo(
    () =>
      processUniswapXResponse({
        permitData,
      }),
    [permitData],
  )
}

export function useTransactionRequestInfo({
  derivedSwapInfo,
  approvalTxInfo,
  account,
}: {
  derivedSwapInfo: DerivedSwapInfo
  approvalTxInfo: ApprovalTxInfo
  account?: AccountMeta
}): TransactionRequestInfo {
  const wrapTransactionRequestInfo = useWrapTransactionRequestInfo({
    derivedSwapInfo,
    account,
  })

  const uniswapXTransactionRequestInfo = useUniswapXTransactionRequestInfo({
    derivedSwapInfo,
  })

  const swapTransactionRequestInfo = useSwapTransactionRequestInfo({
    derivedSwapInfo,
    approvalTxInfo,
  })

  if (derivedSwapInfo.trade.trade && isUniswapX(derivedSwapInfo.trade.trade)) {
    return uniswapXTransactionRequestInfo
  } else if (getIsWrapApplicable({ derivedSwapInfo })) {
    return wrapTransactionRequestInfo
  } else {
    return swapTransactionRequestInfo
  }
}
