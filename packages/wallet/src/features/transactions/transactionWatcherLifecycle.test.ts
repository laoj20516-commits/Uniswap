import { addTransaction, updateTransaction } from 'uniswap/src/features/transactions/slice'
import { TransactionStatus } from 'uniswap/src/features/transactions/types/transactionDetails'
import {
  approveTransactionInfo,
  fiatPurchaseTransactionInfo,
  getTxFixtures,
  transactionDetails,
} from 'uniswap/src/test/fixtures'
import {
  getOnChainTransactionWatchKey,
  getOnChainTransactionWatchRegistrySizeForTests,
  getOnChainTransactionWatchTaskForTests,
  shouldScheduleOnChainWatchFromAction,
  shouldSkipOnChainWatch,
} from 'wallet/src/features/transactions/transactionWatcherLifecycle'
import {
  resetOnChainTransactionWatchRegistryForTests,
  startBlockingOnChainWatchForkForTest,
} from 'wallet/src/test/saga'

describe('transactionWatcherLifecycle', () => {
  beforeEach(() => {
    resetOnChainTransactionWatchRegistryForTests()
  })

  it('should build a stable watch key from from, chainId, and id', () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: approveTransactionInfo(), status: TransactionStatus.Pending }),
    )
    expect(
      getOnChainTransactionWatchKey(
        txDetailsPending.from,
        txDetailsPending.chainId,
        txDetailsPending.id,
      ),
    ).toBe(
      `${txDetailsPending.from.toLowerCase()}:${txDetailsPending.chainId}:${txDetailsPending.id}`,
    )
  })

  it('should skip on-chain watch when classic tx has no hash', () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: approveTransactionInfo(), status: TransactionStatus.Pending }),
    )
    const withoutHash = { ...txDetailsPending, hash: undefined }
    expect(shouldSkipOnChainWatch(withoutHash)).toBe(true)
  })

  it('should skip on-chain watch for local fiat on-ramp placeholder txs', () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: fiatPurchaseTransactionInfo() }),
    )
    expect(shouldSkipOnChainWatch(txDetailsPending)).toBe(true)
  })

  it('should schedule watch on updateTransaction when hash and submission timestamp exist', () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: approveTransactionInfo(), status: TransactionStatus.Pending }),
    )
    expect(
      shouldScheduleOnChainWatchFromAction(
        txDetailsPending,
        updateTransaction.type,
        addTransaction.type,
      ),
    ).toBe(true)
    expect(
      shouldScheduleOnChainWatchFromAction(
        txDetailsPending,
        addTransaction.type,
        addTransaction.type,
      ),
    ).toBe(true)
  })

  it('should cancel running registry tasks on reset', async () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: approveTransactionInfo(), status: TransactionStatus.Pending }),
    )
    const { from, chainId, id } = txDetailsPending

    const { root, registered } = await startBlockingOnChainWatchForkForTest({ from, chainId, id })
    expect(registered.isRunning()).toBe(true)
    expect(getOnChainTransactionWatchRegistrySizeForTests()).toBe(1)

    resetOnChainTransactionWatchRegistryForTests()

    expect(registered.isCancelled()).toBe(true)
    expect(getOnChainTransactionWatchTaskForTests(from, chainId, id)).toBeUndefined()
    expect(getOnChainTransactionWatchRegistrySizeForTests()).toBe(0)

    root.cancel()
    await root.toPromise().catch(() => undefined)
  })

  it('should not schedule watch on update when classic tx is not yet submitted', () => {
    const { txDetailsPending } = getTxFixtures(
      transactionDetails({ typeInfo: approveTransactionInfo(), status: TransactionStatus.Pending }),
    )
    const unsubmitted = {
      ...txDetailsPending,
      options: { ...txDetailsPending.options, rpcSubmissionTimestampMs: undefined },
    }
    expect(
      shouldScheduleOnChainWatchFromAction(
        unsubmitted,
        updateTransaction.type,
        addTransaction.type,
      ),
    ).toBe(false)
  })
})
