/**
 * Shared quote / indicative_quote error mapping — official Trading API parity.
 * POST /v1/quote and POST /v1/indicative_quote must both surface BridgeQuoteUnavailable
 * when cross-chain bridge providers fail with placeholder fallback disabled.
 */
import type { Response } from 'express'
import {
  bridgeQuoteUnavailableJson,
  isBridgeQuoteUnavailableError,
  sendBridgeQuoteUnavailableResponse,
} from './bridgeQuoteErrors.js'

export { sendBridgeQuoteUnavailableResponse, isBridgeQuoteUnavailableError, bridgeQuoteUnavailableJson }

export type TradingApiQuoteErrorBody =
  | ReturnType<typeof bridgeQuoteUnavailableJson>
  | { errorCode: 'QuoteGenerationError'; detail: string }
  | { errorCode: 'InternalServerError'; detail: string }
  | { errorCode: 'RequestDurationLimitReached'; detail: string }
  | { errorCode: 'ResourceNotFound'; detail: string }

function isNoRouteError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const code = (error as { code?: string }).code
  if (code === 'NO_ROUTE') {
    return true
  }
  const msg = error.message.toLowerCase()
  return msg.includes('no route found') || msg === 'no route'
}

function isQuoteDeadlineError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const msg = error.message.toLowerCase()
  return (
    msg.includes('request deadline exceeded') ||
    msg.includes('timeout') ||
    msg.includes('alpharouter: route')
  )
}

export function mapTradingApiQuoteGenerationError(
  error: unknown,
  fallback: 'QuoteGenerationError' | 'InternalServerError' = 'InternalServerError',
): { status: number; body: TradingApiQuoteErrorBody } {
  if (isBridgeQuoteUnavailableError(error)) {
    return {
      status: 500,
      body: bridgeQuoteUnavailableJson(error instanceof Error ? error.message : undefined),
    }
  }
  if (isNoRouteError(error)) {
    return {
      status: 404,
      body: {
        errorCode: 'ResourceNotFound',
        detail: error instanceof Error ? error.message : 'No route found',
      },
    }
  }
  if (isQuoteDeadlineError(error)) {
    return {
      status: 504,
      body: {
        errorCode: 'RequestDurationLimitReached',
        detail: error instanceof Error ? error.message : 'request deadline exceeded',
      },
    }
  }
  if (error instanceof Error) {
    return {
      status: 500,
      body: {
        errorCode: fallback,
        detail: error.message,
      },
    }
  }
  return {
    status: 500,
    body: {
      errorCode: fallback,
      detail: 'Unknown error',
    },
  }
}

export function sendTradingApiQuoteGenerationError(
  res: Response,
  error: unknown,
  fallback: 'QuoteGenerationError' | 'InternalServerError' = 'InternalServerError',
): void {
  const mapped = mapTradingApiQuoteGenerationError(error, fallback)
  res.status(mapped.status).json(mapped.body)
}
