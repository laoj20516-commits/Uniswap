import { providers } from 'ethers'
import { call, delay } from 'typed-redux-saga'

export const RECEIPT_POLL_INTERVAL_MS = 2_000
export const RECEIPT_POLL_MAX_BACKOFF_MS = 30_000
export const RECEIPT_POLL_MAX_CONSECUTIVE_ERRORS = 5

export function getReceiptPollErrorBackoffMs(consecutiveErrors: number): number {
  const exponent = Math.max(0, consecutiveErrors - 1)
  return Math.min(RECEIPT_POLL_INTERVAL_MS * 2 ** exponent, RECEIPT_POLL_MAX_BACKOFF_MS)
}

/** Polls `eth_getTransactionReceipt` until a receipt exists or RPC errors exceed the cap. */
export function* pollForReceipt(
  hash: string,
  provider: providers.Provider,
): Generator<unknown, providers.TransactionReceipt, unknown> {
  let consecutiveErrors = 0

  while (true) {
    try {
      const receipt = (yield* call(
        [provider, provider.getTransactionReceipt],
        hash,
      )) as providers.TransactionReceipt | null
      if (receipt) {
        return receipt
      }
      consecutiveErrors = 0
      yield* delay(RECEIPT_POLL_INTERVAL_MS)
    } catch (error) {
      consecutiveErrors += 1
      if (consecutiveErrors >= RECEIPT_POLL_MAX_CONSECUTIVE_ERRORS) {
        throw error
      }
      yield* delay(getReceiptPollErrorBackoffMs(consecutiveErrors))
    }
  }
}
