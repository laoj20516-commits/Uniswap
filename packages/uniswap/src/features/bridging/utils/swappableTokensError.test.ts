import type { TFunction } from 'i18next'
import { getSwappableTokensErrorText } from 'uniswap/src/features/bridging/utils/swappableTokensError'

describe('getSwappableTokensErrorText', () => {
  const t = ((_: string, options?: { defaultValue?: string }) =>
    options?.defaultValue ?? '') as unknown as TFunction

  it('returns chain mismatch message for 400 token-chain validation errors', () => {
    const message = getSwappableTokensErrorText(
      {
        status: 400,
        body: {
          errorCode: 'RequestValidationError',
          detail: 'Invalid tokenInChainId: 999999 (chain not found)',
        },
      },
      t,
    )

    expect(message).toBe('Token and network mismatch. Switch network and try again.')
  })

  it('returns token unavailable message for 404 not found errors', () => {
    const message = getSwappableTokensErrorText(
      {
        status: 404,
        body: {
          errorCode: 'ResourceNotFound',
          detail: 'Token not found on-chain: 0x1111111111111111111111111111111111111111',
        },
      },
      t,
    )

    expect(message).toBe('This token is unavailable on the selected network.')
  })

  it('returns undefined for unrelated errors', () => {
    const message = getSwappableTokensErrorText(
      {
        status: 500,
        body: {
          errorCode: 'InternalServerError',
          detail: 'Unknown error',
        },
      },
      t,
    )

    expect(message).toBeUndefined()
  })
})
