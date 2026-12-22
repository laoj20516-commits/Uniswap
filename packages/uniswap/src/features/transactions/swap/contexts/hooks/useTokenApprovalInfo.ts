import { keepPreviousData } from '@tanstack/react-query'
import { Currency, CurrencyAmount } from '@uniswap/sdk-core'
import { useEffect, useMemo, useRef } from 'react'
import { useUniswapContextSelector } from 'uniswap/src/contexts/UniswapContext'
import { useCheckApprovalQuery } from 'uniswap/src/data/apiClients/tradingApi/useCheckApprovalQuery'
import { ApprovalRequest, Routing } from 'uniswap/src/data/tradingApi/__generated__/index'
import { AccountMeta } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  convertGasFeeToDisplayValue,
  useActiveGasStrategy,
  useShadowGasStrategies,
} from 'uniswap/src/features/gas/hooks'
import { GasFeeResult, areEqualGasStrategies } from 'uniswap/src/features/gas/types'
import {
  buildSwapCheckApprovalErrorContext,
  publishSwapApprovalDiagnostic,
} from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import {
  ApprovalAction,
  TokenApprovalInfo,
} from 'uniswap/src/features/transactions/swap/types/trade'
import { isUniswapX } from 'uniswap/src/features/transactions/swap/utils/routing'
import {
  getTokenAddressForApi,
  toTradingApiSupportedChainId,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { GasFeeEstimates } from 'uniswap/src/features/transactions/types/transactionDetails'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { getLogger } from 'utilities/src/logger/logger'
import { ONE_MINUTE_MS } from 'utilities/src/time/time'

type Maybe<T> = T | null | undefined
export interface TokenApprovalInfoParams {
  chainId: UniverseChainId
  wrapType: WrapType
  currencyInAmount: Maybe<CurrencyAmount<Currency>>
  currencyOutAmount?: Maybe<CurrencyAmount<Currency>>
  routing: Routing | undefined
  account?: AccountMeta
}

export type ApprovalTxInfo = {
  tokenApprovalInfo: TokenApprovalInfo
  approvalGasFeeResult: GasFeeResult
  revokeGasFeeResult: GasFeeResult
  /** POST check_approval returned approval:null (not batched/skip). */
  noApprovalRequiredFromApi: boolean
  /** Approval UI skipped; batched swap tx embeds approve step. */
  approvalBatchedWithSwap: boolean
  /** check_approval query settled (success or error). */
  approvalCheckSettled: boolean
  /** check_approval refetch in flight — keep prior approval calldata until new data lands. */
  approvalCheckInFlight: boolean
  /** Sticky after approval:null was observed; survives refetch timeout. */
  preservedNoApprovalRequiredFromApi: boolean
}

const NO_APPROVAL_REQUIRED_TOKEN_APPROVAL_INFO: TokenApprovalInfo = {
  action: ApprovalAction.None,
  txRequest: null,
  cancelTxRequest: null,
}

const UNKNOWN_TOKEN_APPROVAL_INFO: TokenApprovalInfo = {
  action: ApprovalAction.Unknown,
  txRequest: null,
  cancelTxRequest: null,
}

type CheckApprovalQueryData = {
  approval?: unknown
  cancel?: unknown
}

function tokenApprovalInfoFromCheckApprovalData(
  data: CheckApprovalQueryData,
): TokenApprovalInfo | null {
  if (data.approval === null) {
    return NO_APPROVAL_REQUIRED_TOKEN_APPROVAL_INFO
  }

  if (!data.approval) {
    return null
  }

  if (data.cancel) {
    return {
      action: ApprovalAction.RevokeAndPermit2Approve,
      txRequest: data.approval,
      cancelTxRequest: data.cancel,
    } satisfies TokenApprovalInfo
  }

  return {
    action: ApprovalAction.Permit2Approve,
    txRequest: data.approval,
    cancelTxRequest: null,
  } satisfies TokenApprovalInfo
}

function resolveStaleTokenApprovalInfo({
  shouldSkipCheckApproval,
  isWrap,
  address,
  awaitingTradeRoute,
  hasQueryData,
  isFetching,
  hasQueryError,
  lastNoApprovalRequired,
  lastPermit2Approval,
}: {
  shouldSkipCheckApproval: boolean
  isWrap: boolean
  address: string | undefined
  awaitingTradeRoute: boolean
  hasQueryData: boolean
  isFetching: boolean
  hasQueryError: boolean
  lastNoApprovalRequired: boolean
  lastPermit2Approval: TokenApprovalInfo | null
}): TokenApprovalInfo | null {
  const shouldUseStaleApproval =
    (shouldSkipCheckApproval && !isWrap && address) ||
    (awaitingTradeRoute && !hasQueryData) ||
    ((isFetching || hasQueryError) && lastNoApprovalRequired) ||
    ((isFetching || hasQueryError) && lastPermit2Approval)

  if (!shouldUseStaleApproval) {
    return null
  }

  if ((isFetching || hasQueryError) && lastNoApprovalRequired) {
    return NO_APPROVAL_REQUIRED_TOKEN_APPROVAL_INFO
  }

  return lastPermit2Approval
}

function useApprovalWillBeBatchedWithSwap(
  chainId: UniverseChainId,
  routing: Routing | undefined,
): boolean {
  const canBatchTransactions = useUniswapContextSelector((ctx) =>
    ctx.getCanBatchTransactions?.(chainId),
  )

  const isBatchableFlow = Boolean(routing && !isUniswapX({ routing }))

  return canBatchTransactions === true && isBatchableFlow
}

export function useTokenApprovalInfo(params: TokenApprovalInfoParams): ApprovalTxInfo {
  const { account, chainId, wrapType, currencyInAmount, currencyOutAmount, routing } = params

  const isWrap = wrapType !== WrapType.NotApplicable

  const address = account?.address
  const inputWillBeWrapped = routing && isUniswapX({ routing })
  // Off-chain orders must have wrapped currencies approved, rather than natives.
  const currencyIn = inputWillBeWrapped
    ? currencyInAmount?.currency.wrapped
    : currencyInAmount?.currency
  const amount = currencyInAmount?.quotient.toString()

  const tokenInAddress = getTokenAddressForApi(currencyIn)

  // Only used for bridging
  const isBridge = routing === Routing.BRIDGE
  const currencyOut = currencyOutAmount?.currency
  const tokenOutAddress = getTokenAddressForApi(currencyOut)

  const activeGasStrategy = useActiveGasStrategy(chainId, 'general')
  const shadowGasStrategies = useShadowGasStrategies(chainId, 'general')

  const approvalRequestArgs: ApprovalRequest | undefined = useMemo(() => {
    const tokenInChainId = toTradingApiSupportedChainId(chainId)
    const tokenOutChainId = toTradingApiSupportedChainId(currencyOut?.chainId)

    if (!address || !amount || !currencyIn || !tokenInAddress || !tokenInChainId) {
      return undefined
    }
    if (isBridge && !tokenOutAddress && !tokenOutChainId) {
      return undefined
    }

    return {
      walletAddress: address,
      token: tokenInAddress,
      amount,
      chainId: tokenInChainId,
      includeGasInfo: true,
      tokenOut: tokenOutAddress,
      tokenOutChainId,
      gasStrategies: [activeGasStrategy, ...(shadowGasStrategies ?? [])],
    }
  }, [
    activeGasStrategy,
    address,
    amount,
    chainId,
    currencyIn,
    currencyOut?.chainId,
    isBridge,
    tokenInAddress,
    tokenOutAddress,
    shadowGasStrategies,
  ])

  const approvalWillBeBatchedWithSwap = useApprovalWillBeBatchedWithSwap(chainId, routing)
  const shouldSkipCheckApproval =
    !approvalRequestArgs || isWrap || !address || approvalWillBeBatchedWithSwap
  // Defer only before the first routed trade — avoids cold quote contention without blocking post-approve refetch.
  const hasSeenTradeRouteRef = useRef(false)
  useEffect(() => {
    if (routing !== undefined) {
      hasSeenTradeRouteRef.current = true
    }
  }, [routing])
  const awaitingTradeRoute = Boolean(
    approvalRequestArgs &&
      !shouldSkipCheckApproval &&
      !hasSeenTradeRouteRef.current &&
      routing === undefined,
  )
  const shouldDeferQuery = shouldSkipCheckApproval || awaitingTradeRoute

  const { data, isLoading, error, isFetching, isFetched } = useCheckApprovalQuery({
    params: shouldDeferQuery ? undefined : approvalRequestArgs,
    immediateGcTime: ONE_MINUTE_MS,
    placeholderData: keepPreviousData,
  })

  const approvalCheckSettled = Boolean(shouldSkipCheckApproval || isFetched || error)
  const noApprovalRequiredFromApi = Boolean(
    !shouldDeferQuery && data && !error && data.approval === null,
  )

  const lastPermit2ApprovalRef = useRef<TokenApprovalInfo | null>(null)
  const lastNoApprovalRequiredRef = useRef(false)

  useEffect(() => {
    lastNoApprovalRequiredRef.current = false
  }, [address, amount, tokenInAddress, chainId])

  useEffect(() => {
    if (noApprovalRequiredFromApi) {
      lastNoApprovalRequiredRef.current = true
    }
  }, [noApprovalRequiredFromApi])

  const tokenApprovalInfo: TokenApprovalInfo = useMemo(() => {
    if (error) {
      getLogger().error(error, {
        tags: { file: 'useTokenApprovalInfo', function: 'useTokenApprovalInfo' },
        extra: {
          approvalRequestArgs,
        },
      })
    }

    if (isWrap || !address || approvalWillBeBatchedWithSwap) {
      return NO_APPROVAL_REQUIRED_TOKEN_APPROVAL_INFO
    }

    if (data) {
      const fromQuery = tokenApprovalInfoFromCheckApprovalData(data)
      if (fromQuery) {
        return fromQuery
      }
    }

    const staleApproval = resolveStaleTokenApprovalInfo({
      shouldSkipCheckApproval,
      isWrap,
      address,
      awaitingTradeRoute,
      hasQueryData: Boolean(data),
      isFetching,
      hasQueryError: Boolean(error),
      lastNoApprovalRequired: lastNoApprovalRequiredRef.current,
      lastPermit2Approval: lastPermit2ApprovalRef.current,
    })

    return staleApproval ?? UNKNOWN_TOKEN_APPROVAL_INFO
  }, [
    address,
    approvalRequestArgs,
    approvalWillBeBatchedWithSwap,
    data,
    error,
    isFetching,
    isWrap,
    shouldSkipCheckApproval,
    awaitingTradeRoute,
  ])

  const resolvedTokenApprovalInfo = useMemo(() => {
    if (
      tokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
      tokenApprovalInfo.action === ApprovalAction.RevokeAndPermit2Approve
    ) {
      lastPermit2ApprovalRef.current = tokenApprovalInfo
      return tokenApprovalInfo
    }
    if (tokenApprovalInfo.action === ApprovalAction.None && noApprovalRequiredFromApi) {
      lastPermit2ApprovalRef.current = null
    }
    return tokenApprovalInfo
  }, [noApprovalRequiredFromApi, tokenApprovalInfo])

  useEffect(() => {
    if (error) {
      recordSwapE2eDiagnostic(
        'useTokenApprovalInfo.checkApprovalError',
        buildSwapCheckApprovalErrorContext({
          code: 'SWAP_CHECK_APPROVAL_FAILED',
          message: error.message,
          token: tokenInAddress,
          walletAddress: address,
          chainId: approvalRequestArgs?.chainId,
        }),
      )
    }
    publishSwapApprovalDiagnostic({
      capturedAt: Date.now(),
      action: resolvedTokenApprovalInfo.action,
      noApprovalRequiredFromApi,
      approvalBatchedWithSwap: approvalWillBeBatchedWithSwap,
      approvalCheckSettled,
      shouldSkipCheckApproval: shouldSkipCheckApproval || awaitingTradeRoute,
      hasApprovalTxInResponse: Boolean(data?.approval),
      hasApproveTxInContext: Boolean(
        resolvedTokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
          resolvedTokenApprovalInfo.action === ApprovalAction.RevokeAndPermit2Approve,
      ),
      reviewCtaText: null,
      expectedReviewCta: null,
      mismatch: false,
      queryError: error?.message ?? null,
      token: tokenInAddress,
      amount,
      walletAddress: address,
      chainId: approvalRequestArgs?.chainId,
    })
  }, [
    address,
    amount,
    approvalCheckSettled,
    approvalRequestArgs?.chainId,
    approvalWillBeBatchedWithSwap,
    data?.approval,
    error,
    noApprovalRequiredFromApi,
    shouldSkipCheckApproval,
    awaitingTradeRoute,
    resolvedTokenApprovalInfo.action,
    tokenInAddress,
  ])

  return useMemo(() => {
    const activeEstimate = data?.gasEstimates?.find((e) =>
      areEqualGasStrategies(e.strategy, activeGasStrategy),
    )

    const noApprovalNeeded = resolvedTokenApprovalInfo.action === ApprovalAction.None
    const noRevokeNeeded =
      resolvedTokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
      resolvedTokenApprovalInfo.action === ApprovalAction.None
    const approvalFee = noApprovalNeeded ? '0' : data?.gasFee
    const revokeFee = noRevokeNeeded ? '0' : data?.cancelGasFee

    const unknownApproval = resolvedTokenApprovalInfo.action === ApprovalAction.Unknown
    const isGasLoading = unknownApproval && (isLoading || isFetching)
    const approvalGasError =
      unknownApproval && !isLoading ? new Error('Approval action unknown') : null

    let gasEstimates: GasFeeEstimates | undefined
    if (activeEstimate) {
      gasEstimates = {
        activeEstimate,
        shadowEstimates: data?.gasEstimates?.filter((e) => e !== activeEstimate),
      }
    }

    const preservedNoApprovalRequiredFromApi =
      lastNoApprovalRequiredRef.current && resolvedTokenApprovalInfo.action === ApprovalAction.None

    return {
      tokenApprovalInfo: resolvedTokenApprovalInfo,
      noApprovalRequiredFromApi,
      preservedNoApprovalRequiredFromApi,
      approvalBatchedWithSwap: approvalWillBeBatchedWithSwap,
      approvalCheckSettled,
      approvalCheckInFlight: Boolean(
        !shouldSkipCheckApproval &&
          isFetching &&
          !(
            resolvedTokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
            resolvedTokenApprovalInfo.action === ApprovalAction.RevokeAndPermit2Approve
          ) &&
          !(
            resolvedTokenApprovalInfo.action === ApprovalAction.None &&
            (noApprovalRequiredFromApi || preservedNoApprovalRequiredFromApi) &&
            approvalCheckSettled
          ),
      ),
      approvalGasFeeResult: {
        value: approvalFee,
        displayValue: convertGasFeeToDisplayValue(approvalFee, activeGasStrategy),
        isLoading: isGasLoading,
        error: approvalGasError,
        gasEstimates,
        activeEstimate,
      },
      revokeGasFeeResult: {
        value: revokeFee,
        displayValue: convertGasFeeToDisplayValue(revokeFee, activeGasStrategy),
        isLoading: isGasLoading,
        error: approvalGasError,
      },
    }
  }, [
    activeGasStrategy,
    approvalCheckSettled,
    approvalWillBeBatchedWithSwap,
    data?.cancelGasFee,
    data?.gasEstimates,
    data?.gasFee,
    isLoading,
    isFetching,
    noApprovalRequiredFromApi,
    resolvedTokenApprovalInfo,
    shouldSkipCheckApproval,
  ])
}
