import { ApiError } from 'uniswap/src/data/tradingApi/__generated__/core/ApiError'
import {
  getTradingApiErrorCode,
  isBridgeQuoteUnavailableError,
} from 'uniswap/src/features/bridging/utils/tradingApiError'

describe('tradingApiError', () => {
  it('should read errorCode from ApiError body', () => {
    const error = new ApiError(
      { method: 'POST', url: '/quote' },
      {
        url: '/quote',
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        body: { errorCode: 'BridgeQuoteUnavailable', detail: 'bridge down' },
      },
      'Unexpected error',
    )

    expect(getTradingApiErrorCode(error)).toBe('BridgeQuoteUnavailable')
    expect(isBridgeQuoteUnavailableError(error)).toBe(true)
  })

  it('should return false for non-ApiError', () => {
    expect(isBridgeQuoteUnavailableError(new Error('fail'))).toBe(false)
  })
})
