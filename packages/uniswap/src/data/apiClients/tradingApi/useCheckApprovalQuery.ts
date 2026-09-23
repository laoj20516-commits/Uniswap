import { UseQueryResult, skipToken } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { useQueryWithImmediateGarbageCollection } from 'uniswap/src/data/apiClients/hooks/useQueryWithImmediateGarbageCollection'
import { fetchCheckApproval } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { stableTradingApiParamsKey } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import { UseQueryWithImmediateGarbageCollectionApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { ApprovalRequest, ApprovalResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { withSwapE2eTraceSpan } from 'uniswap/src/features/transactions/swap/services/swapE2eTrace'
import { SWAP_E2E_PIPELINE_ISSUE_CODES } from 'utilities/src/e2e/swapForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

/** Stable React Query key — omit volatile `gasStrategies` (calldata unchanged; gas uses active strategy at fetch). */
function checkApprovalQueryKeySegment(params: ApprovalRequest | undefined): string {
  if (!params) {
    return 'SKIP_TRADING_API_REQUEST'
  }
  return stableTradingApiParamsKey({
    walletAddress: params.walletAddress,
    token: params.token,
    amount: params.amount,
    chainId: params.chainId,
    tokenOut: params.tokenOut,
    tokenOutChainId: params.tokenOutChainId,
    includeGasInfo: params.includeGasInfo,
  })
}

/** Production: allowance changes on-chain only — do not poll every quote refresh. */
export const CHECK_APPROVAL_STALE_TIME_MS = 30 * ONE_SECOND_MS

export function useCheckApprovalQuery({
  params,
  ...rest
}: UseQueryWithImmediateGarbageCollectionApiHelperHookArgs<
  ApprovalRequest,
  ApprovalResponse
>): UseQueryResult<ApprovalResponse> {
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.approval,
    checkApprovalQueryKeySegment(params),
  ]

  return useQueryWithImmediateGarbageCollection<ApprovalResponse>({
    queryKey,
    queryFn: params
      ? async (): ReturnType<typeof fetchCheckApproval> =>
          await withSwapE2eTraceSpan(
            {
              name: 'Check approval',
              op: 'check_approval',
              data: {
                token: params.token,
                walletAddress: params.walletAddress,
                chainId: params.chainId,
                amount: params.amount,
              },
            },
            async () => await fetchCheckApproval(params),
            {
              enrichSpanData: (result) => ({
                needsApproval: result.approval != null,
                needsRevoke: result.cancel != null,
                requestId: result.requestId,
              }),
              issueOnError: {
                code: SWAP_E2E_PIPELINE_ISSUE_CODES.CHECK_APPROVAL_FAILED,
                mapContext: (): E2eJsonObject => ({
                  token: params.token,
                  walletAddress: params.walletAddress,
                  chainId: params.chainId,
                }),
                mapMessage: (error) =>
                  error instanceof Error ? error.message : 'check_approval request failed',
              },
            },
          )
      : skipToken,
    staleTime: CHECK_APPROVAL_STALE_TIME_MS,
    refetchOnMount: false,
    refetchInterval: false,
    retry: (failureCount, error): boolean => {
      if (failureCount >= 1) {
        return false
      }
      return (
        error instanceof FetchError &&
        (error.response?.status === 500 || error.response?.status === 504)
      )
    },
    retryDelay: ONE_SECOND_MS,
    ...rest,
  })
}
