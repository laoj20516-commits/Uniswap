import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import { ApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import { createApprovalFields } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/utils'
import { SwapTxAndGasInfo } from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'

/**
 * check_approval and swap tx+gas resolve on separate schedules. Overlay live approval calldata
 * so review CTA + executeSwap steps match production (Approve and swap when Permit2 ERC-20 approve is required).
 */
export function mergeLiveApprovalIntoSwapTxContext(
  swapTxContext: SwapTxAndGasInfo,
  approvalTxInfo: ApprovalTxInfo,
): SwapTxAndGasInfo {
  if (swapTxContext.routing === Routing.WRAP || swapTxContext.routing === Routing.UNWRAP) {
    return swapTxContext
  }

  return {
    ...swapTxContext,
    ...createApprovalFields({ approvalTxInfo }),
  } as SwapTxAndGasInfo
}
