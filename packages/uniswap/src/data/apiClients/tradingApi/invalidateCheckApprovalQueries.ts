import { uniswapUrls } from 'uniswap/src/constants/urls'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import {
  type ApprovalResponse,
  withApprovalSatisfied,
} from 'uniswap/src/data/tradingApi/types/tradingApiApprovalResponse'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

const CHECK_APPROVAL_QUERY_KEY_PREFIX = [
  ReactQueryCacheKey.TradingApi,
  uniswapUrls.tradingApiPaths.approval,
] as const

/**
 * After ERC-20 approve mines, immediately reflect approval:null so review CTA advances to
 * Sign and swap while background refetch runs (avoids stale placeholder + 504 deadlock).
 */
export function optimisticCheckApprovalSatisfiedInCache(): void {
  SharedQueryClient.setQueriesData<ApprovalResponse>(
    { queryKey: [...CHECK_APPROVAL_QUERY_KEY_PREFIX] },
    (old) => (old ? withApprovalSatisfied(old) : old),
  )
}

/** After ERC-20 approve / revoke mines, refresh check_approval so review CTA advances (Permit2 path). */
export function invalidateCheckApprovalQueries(): void {
  SharedQueryClient.invalidateQueries({
    queryKey: [...CHECK_APPROVAL_QUERY_KEY_PREFIX],
  }).catch(() => {})
}

/**
 * Local Anvil (automine=false): brief delay before refetch so pending approve txs can be mined
 * and allowance reads do not contend with the same RPC burst as quote refresh.
 */
export function refreshCheckApprovalAfterOnChainApproval(): void {
  optimisticCheckApprovalSatisfiedInCache()
  if (isLocalAnvilForkEnabled()) {
    setTimeout(() => invalidateCheckApprovalQueries(), 1_500)
    return
  }
  invalidateCheckApprovalQueries()
}
