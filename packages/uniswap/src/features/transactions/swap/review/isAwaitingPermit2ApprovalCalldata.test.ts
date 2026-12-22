jest.mock('utilities/src/platform', () => ({
  isInterface: true,
  isMobileApp: false,
  isWeb: true,
}))

import { isAwaitingPermit2ApprovalCalldata } from 'uniswap/src/features/transactions/swap/review/SubmitSwapButton'
import { ApprovalAction } from 'uniswap/src/features/transactions/swap/types/trade'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'

describe('isAwaitingPermit2ApprovalCalldata', () => {
  it('should not spin Finalizing when check_approval settled as Unknown after error', () => {
    const awaiting = isAwaitingPermit2ApprovalCalldata({
      wrapType: WrapType.NotApplicable,
      approvalTxInfo: {
        tokenApprovalInfo: {
          action: ApprovalAction.Unknown,
          txRequest: null,
          cancelTxRequest: null,
        },
        approvalCheckSettled: true,
        approvalCheckInFlight: false,
        noApprovalRequiredFromApi: false,
        preservedNoApprovalRequiredFromApi: false,
      },
      swapTxContext: undefined,
    })
    expect(awaiting).toBe(false)
  })

  it('should await while check_approval is still in flight', () => {
    const awaiting = isAwaitingPermit2ApprovalCalldata({
      wrapType: WrapType.NotApplicable,
      approvalTxInfo: {
        tokenApprovalInfo: {
          action: ApprovalAction.Unknown,
          txRequest: null,
          cancelTxRequest: null,
        },
        approvalCheckSettled: false,
        approvalCheckInFlight: true,
        noApprovalRequiredFromApi: false,
        preservedNoApprovalRequiredFromApi: false,
      },
      swapTxContext: undefined,
    })
    expect(awaiting).toBe(true)
  })
})
