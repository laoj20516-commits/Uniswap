import { UseQueryOptions, UseQueryResult, queryOptions, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useAccountMeta, useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import { DynamicConfigs, SwapConfigKey } from 'uniswap/src/features/gating/configs'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useDynamicConfigValue, useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'
import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import {
  ApprovalTxInfo,
  useTokenApprovalInfo,
} from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import { mergeLiveApprovalIntoSwapTxContext } from 'uniswap/src/features/transactions/swap/contexts/mergeLiveApprovalIntoSwapTxContext'
import { createBridgeSwapTxAndGasInfoService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/bridge/bridgeSwapTxAndGasInfoService'
import { createClassicSwapTxAndGasInfoService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/classic/classicSwapTxAndGasInfoService'
import { FALLBACK_SWAP_REQUEST_POLL_INTERVAL_MS } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/constants'
import { createEVMSwapInstructionsService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/evm/evmSwapInstructionsService'
import { usePresignPermit } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/evm/hooks'
import { createDecorateSwapTxInfoServiceWithEVMLogging } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/evm/logging'
import {
  RoutingServicesMap,
  SwapTxAndGasInfoParameters,
  SwapTxAndGasInfoService,
  createSwapTxAndGasInfoService,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxAndGasInfoService'
import { getSwapTxAndGasInfoQueryKeySegment } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasQueryKeys'
import { createUniswapXSwapTxAndGasInfoService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/uniswapx/uniswapXSwapTxAndGasInfoService'
import { useSwapTxGasExecutionConfig } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/useSwapTxGasExecutionConfig'
import { createWrapTxAndGasInfoService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/wrap/wrapTxAndGasInfoService'
import { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import { SwapTxAndGasInfo } from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'
import { Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import { CurrencyField } from 'uniswap/src/types/currency'
import { useEvent, usePrevious } from 'utilities/src/react/hooks'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'

/**
 * **Swap tx + gas data — how to consume**
 *
 * - **React Query / low-level**: `useSwapTxAndGasInfoQuery()` → `data`, `isFetching`, `isPlaceholderData`,
 *   `status`, `fetchStatus`, `error`, `refetch`, … (same subscription/cache as `useSwapTxAndGasInfo`).
 * - **Product semantics / UI**: `useSwapTxGasQueryMeta()` or `useDebouncedGasInfo().swapTxGasQueryMeta` →
 *   `isPlaceholderData` (RQ), `isHookPlaceholderData` (in-form `usePrevious` while refetching), `isSwapTxGasSkeleton`.
 *
 * `useSwapParams()` is shared when composing custom `useQuery` options next to these hooks.
 */

const EMPTY_SWAP_TX_AND_GAS_INFO: SwapTxAndGasInfo = {
  routing: Routing.CLASSIC,
  txRequests: undefined,
  approveTxRequest: undefined,
  revocationTxRequest: undefined,
  gasFee: { isLoading: false, error: null },
  gasFeeEstimation: {},
  trade: undefined,
  permit: undefined,
  swapRequestArgs: undefined,
  unsigned: false,
  atomicBatch: false,
} satisfies SwapTxAndGasInfo

/** Service path: no Trade yet and no prior successful fetch — show skeleton (e.g. NetworkFee loading) instead of empty gas. */
const SKELETON_SWAP_TX_AND_GAS_INFO: SwapTxAndGasInfo = {
  ...EMPTY_SWAP_TX_AND_GAS_INFO,
  gasFee: { isLoading: true, error: null },
}

// Re-export for call sites that imported delegation from this module
export { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'

export function useIsSmartWalletFlow(): boolean {
  return !!useSwapDelegationAddress()
}

export function useSwapTxAndGasInfoService(): SwapTxAndGasInfoService<Trade | undefined> {
  const swapTxGasExecutionConfig = useSwapTxGasExecutionConfig()
  const presignPermit = usePresignPermit()
  const trace = useTrace()
  const transactionSettings = useTransactionSettingsContext()
  const swapDelegationAddress = useSwapDelegationAddress()
  const instructionService = useMemo(() => {
    return createEVMSwapInstructionsService({
      ...swapTxGasExecutionConfig,
      presignPermit,
      swapDelegationAddress,
    })
  }, [swapTxGasExecutionConfig, presignPermit, swapDelegationAddress])

  const decorateWithEVMLogging = useEvent(
    createDecorateSwapTxInfoServiceWithEVMLogging({ trace, transactionSettings }),
  )

  const classicSwapTxInfoService = useMemo(() => {
    const classicService = createClassicSwapTxAndGasInfoService({
      ...swapTxGasExecutionConfig,
      transactionSettings,
      instructionService,
    })
    return decorateWithEVMLogging(classicService)
  }, [swapTxGasExecutionConfig, transactionSettings, instructionService, decorateWithEVMLogging])

  const bridgeSwapTxInfoService = useMemo(() => {
    const bridgeService = createBridgeSwapTxAndGasInfoService({
      ...swapTxGasExecutionConfig,
      transactionSettings,
      instructionService,
    })
    return decorateWithEVMLogging(bridgeService)
  }, [swapTxGasExecutionConfig, transactionSettings, instructionService, decorateWithEVMLogging])

  const uniswapXSwapTxInfoService = useMemo(() => {
    return createUniswapXSwapTxAndGasInfoService()
  }, [])

  const wrapTxInfoService = useMemo(() => {
    return createWrapTxAndGasInfoService({
      ...swapTxGasExecutionConfig,
    })
  }, [swapTxGasExecutionConfig])

  /** Wrap/unwrap: `WrapTrade` from derived info + `wrapTxInfoService` for WRAP/UNWRAP routing. */
  const services = useMemo(() => {
    return {
      [Routing.CLASSIC]: classicSwapTxInfoService,
      [Routing.BRIDGE]: bridgeSwapTxInfoService,
      [Routing.PRIORITY]: uniswapXSwapTxInfoService,
      [Routing.DUTCH_V2]: uniswapXSwapTxInfoService,
      [Routing.DUTCH_V3]: uniswapXSwapTxInfoService,
      [Routing.WRAP]: wrapTxInfoService,
      [Routing.UNWRAP]: wrapTxInfoService,
      // Order-style routings: reuse UniswapX gas/tx helpers until dedicated limit-order services exist.
      [Routing.LIMIT_ORDER]: uniswapXSwapTxInfoService as RoutingServicesMap[Routing.LIMIT_ORDER],
      [Routing.DUTCH_LIMIT]: uniswapXSwapTxInfoService as RoutingServicesMap[Routing.DUTCH_LIMIT],
    } satisfies RoutingServicesMap
  }, [
    classicSwapTxInfoService,
    bridgeSwapTxInfoService,
    uniswapXSwapTxInfoService,
    wrapTxInfoService,
  ])

  return useMemo(() => {
    return createSwapTxAndGasInfoService({ services })
  }, [services])
}

function createGetQueryOptions(ctx: {
  swapTxAndGasInfoService: SwapTxAndGasInfoService<Trade | undefined>
  refetchInterval: number
}) {
  return function getQueryOptions(
    params: SwapTxAndGasInfoParameters<Trade | undefined>,
  ): UseQueryOptions<
    SwapTxAndGasInfo,
    Error,
    SwapTxAndGasInfo,
    (string | ReturnType<typeof getSwapTxAndGasInfoQueryKeySegment>)[]
  > {
    return queryOptions({
      queryKey: ['swapTxAndGasInfo', getSwapTxAndGasInfoQueryKeySegment(params)],
      queryFn: () => {
        return ctx.swapTxAndGasInfoService.getSwapTxAndGasInfo(params)
      },
      refetchInterval: ctx.refetchInterval,
      // No swap tx+gas to resolve until we have a Trade (incl. synthetic WrapTrade)
      enabled: Boolean(params.trade),
      // While disabled, TanStack Query still uses placeholder when status is pending + data undefined:
      // show last successful result from the observer (see query-core #lastQueryWithDefinedData), not EMPTY.
      // When Trade exists, return undefined here so we do not reuse unrelated trades' gas; the hook's
      // usePrevious + getCanUsePlaceholderData handles smooth refetches for the in-flight trade case.
      placeholderData: (previousData) => (params.trade ? undefined : previousData),
    })
  }
}

/** Shared inputs for `useSwapTxAndGasInfoQuery` / custom query composition. See file docblock for consumption guide. */
export function useSwapParams(): {
  approvalTxInfo: ApprovalTxInfo
  derivedSwapInfo: DerivedSwapInfo
  trade: Trade | undefined
  canBatchTransactions: boolean
  isBatchingCapabilityPending: boolean
  swapDelegationAddress: string | undefined
} {
  const { derivedSwapInfo } = useSwapFormContext()

  const account = useAccountMeta()
  const { getCanBatchTransactions } = useUniswapContext()
  const swapDelegationAddress = useSwapDelegationAddress()

  const {
    chainId,
    wrapType,
    currencyAmounts,
    trade: { trade },
  } = derivedSwapInfo

  const approvalTxInfo = useTokenApprovalInfo({
    account,
    chainId,
    wrapType,
    currencyInAmount: currencyAmounts[CurrencyField.INPUT],
    currencyOutAmount: currencyAmounts[CurrencyField.OUTPUT],
    routing: trade?.routing,
  })

  const batchingCapability = getCanBatchTransactions?.(chainId)

  return {
    approvalTxInfo,
    derivedSwapInfo,
    trade: trade ?? undefined,
    canBatchTransactions: batchingCapability === true,
    isBatchingCapabilityPending: batchingCapability === undefined,
    swapDelegationAddress,
  }
}

function useSwapTxAndGasInfoQueryFromParams(
  params: SwapTxAndGasInfoParameters<Trade | undefined>,
): UseQueryResult<SwapTxAndGasInfo, Error> {
  const swapTxAndGasInfoService = useSwapTxAndGasInfoService()
  const serviceBased = useFeatureFlag(FeatureFlags.ServiceBasedSwapTransactionInfo)

  const refetchInterval = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.TradingApiSwapRequestMs,
    FALLBACK_SWAP_REQUEST_POLL_INTERVAL_MS,
  )

  const getQueryOptions = useEvent(
    createGetQueryOptions({ swapTxAndGasInfoService, refetchInterval }),
  )

  const baseOptions = getQueryOptions(params)

  return useQuery({
    ...baseOptions,
    // EIP-7702 delegated swaps do not need EIP-5792 atomic-batch capabilities. Do not block
    // `/v1/swap_7702` while getCapabilities is still Unknown.
    enabled:
      serviceBased &&
      Boolean(params.trade) &&
      (!params.isBatchingCapabilityPending || Boolean(params.swapDelegationAddress)),
  })
}

/**
 * Full TanStack `UseQueryResult` for service-based swap tx + gas (same cache key as {@link useSwapTxAndGasInfo}).
 *
 * Use when you need **`data`**, **`isFetching`**, **`isPlaceholderData`**, **`status` / `fetchStatus`**, **`error`**, etc.
 * For UI-only flags without importing query types, prefer {@link useSwapTxGasQueryMeta}.
 */
export function useSwapTxAndGasInfoQuery(): UseQueryResult<SwapTxAndGasInfo, Error> {
  const params = useSwapParams()
  return useSwapTxAndGasInfoQueryFromParams(params)
}

function useSwapTxAndGasInfoBundle(): {
  swapTxAndGasInfo: SwapTxAndGasInfo
  isPlaceholderData: boolean
  isHookPlaceholderData: boolean
  isSwapTxGasSkeleton: boolean
} {
  const params = useSwapParams()
  const serviceBased = useFeatureFlag(FeatureFlags.ServiceBasedSwapTransactionInfo)
  const query = useSwapTxAndGasInfoQueryFromParams(params)
  const { data, isPlaceholderData } = query

  const prevData = usePrevious(data)
  const prevParams = usePrevious(params)

  const canUsePlaceholderData = useMemo(
    () => getCanUsePlaceholderData(params, prevParams),
    [params, prevParams],
  )
  const placeholderData = canUsePlaceholderData ? prevData : undefined

  const isHookPlaceholderData = Boolean(serviceBased && placeholderData && data === undefined)

  const isSwapTxGasSkeleton = Boolean(
    serviceBased && !params.trade && data === undefined && !placeholderData,
  )

  const swapTxAndGasInfo = useMemo(() => {
    const base =
      data ??
      placeholderData ??
      (isSwapTxGasSkeleton ? SKELETON_SWAP_TX_AND_GAS_INFO : EMPTY_SWAP_TX_AND_GAS_INFO)

    return mergeLiveApprovalIntoSwapTxContext(base, params.approvalTxInfo)
  }, [data, placeholderData, isSwapTxGasSkeleton, params.approvalTxInfo])

  return { swapTxAndGasInfo, isPlaceholderData, isHookPlaceholderData, isSwapTxGasSkeleton }
}

export function useSwapTxAndGasInfo(): SwapTxAndGasInfo {
  return useSwapTxAndGasInfoBundle().swapTxAndGasInfo
}

/**
 * Product-facing flags for swap tx+gas display (no `UseQueryResult` types).
 *
 * See module docblock: combine with {@link useDebouncedGasInfo} as `swapTxGasQueryMeta` for the footer gas row.
 */
export function useSwapTxGasQueryMeta(): {
  isPlaceholderData: boolean
  isHookPlaceholderData: boolean
  isSwapTxGasSkeleton: boolean
} {
  const { isPlaceholderData, isHookPlaceholderData, isSwapTxGasSkeleton } =
    useSwapTxAndGasInfoBundle()
  return { isPlaceholderData, isHookPlaceholderData, isSwapTxGasSkeleton }
}

/**
 * Returns true if the params have updated in such a way that the previous query result should be used as placeholder data while fetching the new result,
 * rather than showing a brief loading state in the UX.
 */
function getCanUsePlaceholderData(
  params: SwapTxAndGasInfoParameters<Trade | undefined>,
  prevParams?: SwapTxAndGasInfoParameters<Trade | undefined>,
): boolean {
  if (prevParams?.trade && params.trade) {
    const prevApproval = prevParams.approvalTxInfo.tokenApprovalInfo
    const nextApproval = params.approvalTxInfo.tokenApprovalInfo
    const approvalUnchanged =
      prevApproval.action === nextApproval.action &&
      Boolean(prevApproval.txRequest) === Boolean(nextApproval.txRequest) &&
      Boolean(prevApproval.cancelTxRequest) === Boolean(nextApproval.cancelTxRequest)
    const tradeInputUnchanged =
      (prevParams.trade.tradeType === params.trade.tradeType &&
        prevParams.trade.inputAmount.equalTo(params.trade.inputAmount)) ||
      prevParams.trade.outputAmount.equalTo(params.trade.outputAmount)
    const batchingUnchanged =
      Boolean(prevParams.canBatchTransactions) === Boolean(params.canBatchTransactions) &&
      Boolean(prevParams.isBatchingCapabilityPending) === Boolean(params.isBatchingCapabilityPending)
    const delegationUnchanged =
      (prevParams.swapDelegationAddress?.toLowerCase() ?? null) ===
      (params.swapDelegationAddress?.toLowerCase() ?? null)

    return approvalUnchanged && tradeInputUnchanged && batchingUnchanged && delegationUnchanged
  }

  return false
}
