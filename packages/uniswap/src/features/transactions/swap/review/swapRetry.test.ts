import { ProtocolItems } from 'uniswap/src/data/tradingApi/__generated__'
import { TransactionStepFailedError } from 'uniswap/src/features/transactions/errors'
import { TransactionStepType } from 'uniswap/src/features/transactions/steps/types'
import {
  createGetOnPressRetry,
  excludeUniswapXFromSelectedProtocols,
  isUniswapXBackendRejectionError,
} from 'uniswap/src/features/transactions/swap/review/swapRetry'
import { DEFAULT_PROTOCOL_OPTIONS } from 'uniswap/src/features/transactions/swap/utils/protocols'

describe('swapRetry', () => {
  it('excludeUniswapXFromSelectedProtocols removes UNISWAPX_V2 only', () => {
    expect(excludeUniswapXFromSelectedProtocols([...DEFAULT_PROTOCOL_OPTIONS])).toEqual([
      ProtocolItems.V4,
      ProtocolItems.V3,
      ProtocolItems.V2,
    ])
  })

  it('isUniswapXBackendRejectionError matches UniswapX sign backend failures', () => {
    const error = new TransactionStepFailedError({
      message: 'fail',
      step: { type: TransactionStepType.UniswapXSignature } as never,
      isBackendRejection: true,
    })
    expect(isUniswapXBackendRejectionError(error)).toBe(true)
  })

  it('createGetOnPressRetry returns excludeUniswapX for UniswapX backend rejection', () => {
    const excludeUniswapX = jest.fn()
    const getOnPressRetry = createGetOnPressRetry({
      disableOneClickSwap: jest.fn(),
      excludeUniswapX,
    })

    const error = new TransactionStepFailedError({
      message: 'fail',
      step: { type: TransactionStepType.UniswapXSignature } as never,
      isBackendRejection: true,
    })

    const retry = getOnPressRetry(error)
    expect(retry).toBe(excludeUniswapX)
    retry?.()
    expect(excludeUniswapX).toHaveBeenCalled()
  })

  it('createGetOnPressRetry returns disableOneClickSwap for batched swap failures', () => {
    const disableOneClickSwap = jest.fn()
    const getOnPressRetry = createGetOnPressRetry({
      disableOneClickSwap,
      excludeUniswapX: jest.fn(),
    })

    const error = new TransactionStepFailedError({
      message: 'fail',
      step: { type: TransactionStepType.SwapTransactionBatched } as never,
    })

    expect(getOnPressRetry(error)).toBe(disableOneClickSwap)
  })
})
