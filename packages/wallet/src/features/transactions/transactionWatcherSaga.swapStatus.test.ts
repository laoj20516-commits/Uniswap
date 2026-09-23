import { SwapStatus } from 'uniswap/src/data/tradingApi/__generated__'
import { TransactionStatus } from 'uniswap/src/features/transactions/types/transactionDetails'
import { SWAP_STATUS_TO_TX_STATUS } from 'wallet/src/features/transactions/transactionWatcherSaga'

describe('SWAP_STATUS_TO_TX_STATUS (bridge swap status mapping)', () => {
  it('maps NOT_FOUND to TransactionStatus.Unknown so bridge polling stops and UI shows unknown', () => {
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.NOT_FOUND]).toBe(TransactionStatus.Unknown)
  })

  it('maps all finalized bridge swap statuses to a non-pending transaction status', () => {
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.SUCCESS]).toBe(TransactionStatus.Success)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.FAILED]).toBe(TransactionStatus.Failed)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.EXPIRED]).toBe(TransactionStatus.Expired)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.PENDING]).toBe(TransactionStatus.Pending)
  })
})
