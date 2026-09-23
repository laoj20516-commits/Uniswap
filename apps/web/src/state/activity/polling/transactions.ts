import { useAccount } from 'hooks/useAccount'
import useCurrentBlockTimestamp from 'hooks/useCurrentBlockTimestamp'
import useBlockNumber from 'lib/hooks/useBlockNumber'
import ms from 'ms'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { CanceledError, RetryableError, retry } from 'state/activity/polling/retry'
import { OnActivityUpdate } from 'state/activity/types'
import { useAppDispatch } from 'state/hooks'
import { useMultichainTransactions, useTransactionRemover } from 'state/transactions/hooks'
import { checkedTransaction } from 'state/transactions/reducer'
import { PendingTransactionDetails } from 'state/transactions/types'
import { isPendingTx } from 'state/transactions/utils'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { RetryOptions, UniverseChainId } from 'uniswap/src/features/chains/types'
import { TransactionReceipt } from 'viem'
import { usePublicClient } from 'wagmi'

interface Transaction {
  addedTime: number
  receipt?: unknown
  lastCheckedBlockNumber?: number
  lastCheckedAt?: number
}

/**
 * Idle tip (Anvil automine after the last wallet tx, private nets): blocks stop advancing.
 * Same-block receipt poll is time-gated via `lastCheckedAt` so Permit2 → mint still finalizes.
 */
export const PENDING_RECEIPT_IDLE_RECHECK_MS = 1_000
/**
 * Per-fetch cancel budget. Must exceed typical `eth_getTransactionReceipt` not-found latency on
 * Anvil / proxied RPC (often ~4–6s); a 3s budget canceled every healthy NotFound and left swaps
 * Pending forever (no Confirmed ActivityPopup / SWAP_TRANSACTION_COMPLETED).
 */
const PENDING_RECEIPT_FETCH_BUDGET_MS = 30_000

function isReceiptMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }
  const name = (error as { name?: string }).name
  const message = String((error as { message?: string }).message ?? '')
  return (
    name === 'TransactionReceiptNotFoundError' ||
    name === 'TransactionNotFoundError' ||
    /could not be found|not been mined|not found/i.test(message)
  )
}

export function shouldCheck(
  lastBlockNumber: number,
  tx: Transaction,
  now: number = Date.now(),
): boolean {
  if (tx.receipt) {
    return false
  }
  if (!tx.lastCheckedBlockNumber) {
    return true
  }
  const blocksSinceCheck = lastBlockNumber - tx.lastCheckedBlockNumber
  if (blocksSinceCheck < 1) {
    // Tip unchanged since last poll — only recheck after the idle budget.
    const lastCheckedAt = tx.lastCheckedAt ?? tx.addedTime
    return now - lastCheckedAt >= PENDING_RECEIPT_IDLE_RECHECK_MS
  }
  const minutesPending = (now - tx.addedTime) / ms(`1m`)
  if (minutesPending > 60) {
    // every 10 blocks if pending longer than an hour
    return blocksSinceCheck > 9
  } else if (minutesPending > 5) {
    // every 3 blocks if pending longer than 5 minutes
    return blocksSinceCheck > 2
  } else {
    // otherwise every block
    return true
  }
}

const DEFAULT_RETRY_OPTIONS: RetryOptions = { n: 1, minWait: 0, maxWait: 0 }

function usePendingTransactions(chainId?: UniverseChainId) {
  const multichainTransactions = useMultichainTransactions()
  return useMemo(() => {
    if (!chainId) {
      return []
    }
    return multichainTransactions.flatMap(([tx, txChainId]) => {
      // Avoid polling for already-deposited bridge transactions, as they will be finalized by the bridge updater.
      if (isPendingTx(tx, /* skipDepositedBridgeTxs = */ true) && txChainId === chainId) {
        // Ignore batch txs which need to be polled against wallet instead of chain.
        return tx.batchInfo ? [] : [tx]
      } else {
        return []
      }
    })
  }, [chainId, multichainTransactions])
}

export function usePollPendingTransactions(onActivityUpdate: OnActivityUpdate) {
  const account = useAccount()
  const publicClient = usePublicClient()

  const pendingTransactions = usePendingTransactions(account.chainId)
  const hasPending = pendingTransactions.length > 0
  const blockTimestamp = useCurrentBlockTimestamp({
    refetchInterval: !hasPending ? false : undefined,
  })

  const lastBlockNumber = useBlockNumber()
  const removeTransaction = useTransactionRemover()
  const dispatch = useAppDispatch()
  const inFlightHashesRef = useRef<Set<string>>(new Set())

  const getReceipt = useCallback(
    (
      tx: PendingTransactionDetails,
    ): { promise: Promise<TransactionReceipt>; cancel: () => void } => {
      if (!publicClient || !account.chainId) {
        throw new Error('No publicClient or chainId')
      }
      const retryOptions =
        getChainInfo(account.chainId)?.pendingTransactionsRetryOptions ?? DEFAULT_RETRY_OPTIONS
      return retry(
        () =>
          publicClient
            .getTransactionReceipt({ hash: tx.hash as `0x${string}` })
            .then(async (receipt) => {
              if (receipt === null) {
                if (account.isConnected) {
                  // Remove transactions past their deadline or - if there is no deadline - older than 6 hours.
                  if (tx.deadline) {
                    // Deadlines are expressed as seconds since epoch, as they are used on-chain.
                    if (blockTimestamp && tx.deadline < Number(blockTimestamp)) {
                      removeTransaction(tx.hash)
                    }
                  } else if (tx.addedTime + ms(`6h`) < Date.now()) {
                    removeTransaction(tx.hash)
                  }
                }
                throw new RetryableError()
              }
              return receipt
            })
            .catch((error) => {
              // viem throws (does not return null) when the receipt is missing — treat as retryable.
              if (isReceiptMissingError(error)) {
                if (account.isConnected) {
                  if (tx.deadline) {
                    if (blockTimestamp && tx.deadline < Number(blockTimestamp)) {
                      removeTransaction(tx.hash)
                    }
                  } else if (tx.addedTime + ms(`6h`) < Date.now()) {
                    removeTransaction(tx.hash)
                  }
                }
                throw new RetryableError()
              }
              throw error
            }),
        retryOptions,
      )
    },
    [account.chainId, account.isConnected, blockTimestamp, publicClient, removeTransaction],
  )

  const pollPendingReceipts = useCallback(() => {
    if (!account.chainId || !publicClient || !lastBlockNumber || !hasPending) {
      return () => undefined
    }

    const now = Date.now()
    const cancels = pendingTransactions
      .filter((tx) => shouldCheck(lastBlockNumber, tx, now))
      .filter((tx) => !inFlightHashesRef.current.has(tx.hash))
      .map((tx) => {
        inFlightHashesRef.current.add(tx.hash)
        const { promise, cancel } = getReceipt(tx)
        // Hung eth_getTransactionReceipt must not pin `inFlight` forever — otherwise idle
        // Anvil tips never finalize and Permit2 → mint stalls in waitForTransaction.
        const budgetId = window.setTimeout(cancel, PENDING_RECEIPT_FETCH_BUDGET_MS)
        promise
          .then((receipt) => {
            if (!account.chainId) {
              return
            }
            onActivityUpdate({
              type: 'transaction',
              chainId: account.chainId,
              original: tx,
              update: {
                status:
                  receipt.status === 'success'
                    ? TransactionStatus.Confirmed
                    : TransactionStatus.Failed,
                info: tx.info,
              },
            })
          })
          .catch((error) => {
            if (error instanceof CanceledError || !account.chainId) {
              return
            }
            dispatch(
              checkedTransaction({
                account: tx.from,
                chainId: account.chainId,
                hash: tx.hash,
                blockNumber: lastBlockNumber,
                checkedAt: Date.now(),
              }),
            )
          })
          .finally(() => {
            window.clearTimeout(budgetId)
            inFlightHashesRef.current.delete(tx.hash)
          })
        return () => {
          window.clearTimeout(budgetId)
          cancel()
        }
      })

    return () => {
      cancels.forEach((cancel) => cancel())
    }
  }, [
    account.chainId,
    publicClient,
    lastBlockNumber,
    getReceipt,
    pendingTransactions,
    hasPending,
    dispatch,
    onActivityUpdate,
  ])

  useEffect(() => {
    return pollPendingReceipts()
  }, [pollPendingReceipts])

  // Tip may stall (Anvil automine). Drive `shouldCheck` again so `lastCheckedAt` can unblock.
  // Do not cancel in-flight fetches on every tick — that races healthy receipt polls under load.
  // Hung RPC is liberated by the per-fetch budget timeout in `pollPendingReceipts`.
  useEffect(() => {
    if (!hasPending || !lastBlockNumber) {
      return undefined
    }
    const timer = window.setInterval(() => {
      pollPendingReceipts()
    }, PENDING_RECEIPT_IDLE_RECHECK_MS)
    return () => {
      window.clearInterval(timer)
    }
  }, [hasPending, lastBlockNumber, pollPendingReceipts])
}
