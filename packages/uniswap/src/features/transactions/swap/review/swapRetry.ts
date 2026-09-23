import { ProtocolItems } from 'uniswap/src/data/tradingApi/__generated__'
import { TransactionStepFailedError } from 'uniswap/src/features/transactions/errors'
import { TransactionStepType } from 'uniswap/src/features/transactions/steps/types'
import type { FrontendSupportedProtocol } from 'uniswap/src/features/transactions/swap/utils/protocols'

export function isUniswapXBackendRejectionError(error: Error | undefined): boolean {
  return (
    error instanceof TransactionStepFailedError &&
    error.isBackendRejection &&
    error.step.type === TransactionStepType.UniswapXSignature
  )
}

export function excludeUniswapXFromSelectedProtocols(
  selectedProtocols: FrontendSupportedProtocol[],
): FrontendSupportedProtocol[] {
  return selectedProtocols.filter((protocol) => protocol !== ProtocolItems.UNISWAPX_V2)
}

export type SwapOnPressRetryFactory = (error: Error | undefined) => (() => void) | undefined

export function createGetOnPressRetry(ctx: {
  disableOneClickSwap: () => void
  excludeUniswapX: () => void
}): SwapOnPressRetryFactory {
  return function getOnPressRetry(error: Error | undefined): (() => void) | undefined {
    if (!(error instanceof TransactionStepFailedError)) {
      return undefined
    }
    if (error.step.type === TransactionStepType.SwapTransactionBatched) {
      return ctx.disableOneClickSwap
    }
    if (isUniswapXBackendRejectionError(error)) {
      return ctx.excludeUniswapX
    }
    return undefined
  }
}
