import type { TFunction } from 'i18next'

type TradingApiErrorBody = {
  errorCode?: string
  detail?: string
}

type TradingApiErrorLike = {
  status?: number
  body?: TradingApiErrorBody
}

function isTradingApiErrorLike(error: unknown): error is TradingApiErrorLike {
  return typeof error === 'object' && error !== null
}

/**
 * Map Trading API swappable-tokens errors to user-facing copy.
 * Keeps deterministic contract errors (400/404) explicit in token selector UI.
 */
export function getSwappableTokensErrorText(
  error: unknown,
  t: TFunction,
): string | undefined {
  if (!isTradingApiErrorLike(error)) {
    return undefined
  }

  const status = error.status
  const detail = error.body?.detail ?? ''
  const detailLower = detail.toLowerCase()

  if (
    status === 400 &&
    (detailLower.includes('tokeninchainid') ||
      detailLower.includes('invalid tokenin address format') ||
      detailLower.includes('normalize tokenin') ||
      detailLower.includes('token and tokeninchainid are required'))
  ) {
    return t('token.selector.bridging.error.chainMismatch', {
      defaultValue: 'Token and network mismatch. Switch network and try again.',
    })
  }

  if (status === 404 || detailLower.includes('token not found on-chain')) {
    return t('token.selector.bridging.error.tokenUnavailable', {
      defaultValue: 'This token is unavailable on the selected network.',
    })
  }

  return undefined
}

