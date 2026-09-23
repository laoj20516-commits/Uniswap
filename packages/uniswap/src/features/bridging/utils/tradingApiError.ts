import { ApiError } from 'uniswap/src/data/tradingApi/__generated__/core/ApiError'

type TradingApiErrorBody = {
  errorCode?: string
  detail?: string
}

export function getTradingApiErrorCode(error: unknown): string | undefined {
  if (error instanceof ApiError && error.body && typeof error.body === 'object') {
    const body = error.body as TradingApiErrorBody
    return typeof body.errorCode === 'string' ? body.errorCode : undefined
  }
  return undefined
}

export function isBridgeQuoteUnavailableError(error: unknown): boolean {
  return getTradingApiErrorCode(error) === 'BridgeQuoteUnavailable'
}
