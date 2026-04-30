/**
 * Call-shape helpers: EIP-1193 / `wallet_sendCalls` ↔ Trading API `TransactionRequest` for 7702 encode
 * (Extension `SendCallsRequestHandler`, Mobile `handleSendCalls`). Sequential multi-tx when
 * `shouldSendWalletCallsSequentially` is true; `generateBatchId` for new batches.
 */
import { TransactionRequest } from 'uniswap/src/data/tradingApi/__generated__/models/TransactionRequest'
import { EthTransaction } from 'uniswap/src/types/walletConnect'
import type { Address } from 'viem'
import {
  Eip5792AddressHexSchema,
  Eip5792CallDataHexSchema,
  Eip5792QuantityHexSchema,
} from 'wallet/src/features/dappRequests/types'

/**
 * Generates a random batch ID in the format of 0x followed by 64 hex characters
 * @returns A string in the format of 0x followed by 64 hex characters
 */
export function generateBatchId(): string {
  const randomBytes = crypto.getRandomValues(new Uint8Array(32))
  const hexBytes = Array.from(randomBytes).map((byte) => {
    return byte.toString(16).padStart(2, '0')
  })
  return `0x${hexBytes.join('')}`
}

/**
 * Converts EIP-1193-style `eth_sendTransaction` / `wallet_sendCalls` call objects into Trading API
 * {@link TransactionRequest} rows (e.g. wallet encode-7702).
 *
 * - **Dropped**: invalid `chainId`, missing `to`, malformed hex, or calldata with an odd nibble count
 *   after `0x` (not whole bytes). Rows without `to` are skipped because the Trading API requires a
 *   recipient address (contract creation batches are not encoded here).
 * - **Defaults**: omitted `data` → `0x`; omitted `value` → `0x0`.
 * - **Passthrough**: non-empty `gasLimit` / `gasPrice` when they are valid `0x` quantities.
 */
export function transformCallsToTransactionRequests(
  calls: EthTransaction[],
  chainId: number,
  accountAddress: Address,
): TransactionRequest[] {
  if (!Number.isInteger(chainId) || chainId <= 0) {
    return []
  }

  return calls
    .map((call): TransactionRequest | undefined => {
      if (call.to === undefined || call.to === '') {
        return undefined
      }

      const data = call.data ?? '0x'
      const value = call.value ?? '0x0'

      if (!Eip5792AddressHexSchema.safeParse(call.to).success) {
        return undefined
      }
      if (!Eip5792CallDataHexSchema.safeParse(data).success) {
        return undefined
      }
      if (!Eip5792QuantityHexSchema.safeParse(value).success) {
        return undefined
      }

      const out: TransactionRequest = {
        to: call.to,
        data,
        value,
        from: accountAddress,
        chainId: chainId as TransactionRequest['chainId'],
      }

      if (call.gasLimit !== undefined && call.gasLimit !== '') {
        if (Eip5792QuantityHexSchema.safeParse(call.gasLimit).success) {
          out.gasLimit = call.gasLimit
        }
      }
      if (call.gasPrice !== undefined && call.gasPrice !== '') {
        if (Eip5792QuantityHexSchema.safeParse(call.gasPrice).success) {
          out.gasPrice = call.gasPrice
        }
      }

      return out
    })
    .filter((row): row is TransactionRequest => row !== undefined)
}

/** Maps Trading API transaction requests to EIP-1193-style txs for sequential `wallet_sendCalls` execution. */
export function transactionRequestsToEthTransactions(requests: TransactionRequest[]): EthTransaction[] {
  return requests.map((tr) => ({
    to: tr.to,
    data: tr.data,
    value: tr.value,
    from: tr.from,
  }))
}

/**
 * When `atomicRequired` is false and there is more than one executable call, EIP-5792 allows sequential
 * on-chain txs (non-atomic batch). Single-call batches still use one transaction.
 */
export function shouldSendWalletCallsSequentially(
  atomicRequired: boolean | undefined,
  transactionalCallCount: number,
): boolean {
  return atomicRequired === false && transactionalCallCount > 1
}
