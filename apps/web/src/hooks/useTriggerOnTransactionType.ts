import { useEffect, useMemo } from 'react'
import { usePendingTransactions } from 'state/transactions/hooks'
import { getWebTransactionType, WebTransactionType } from 'state/transactions/types'
import { usePrevious } from 'utilities/src/react/hooks'

/**
 * Trigger a function when a transaction of a given type is confirmed
 * @param type - The type of transaction to trigger on (WebTransactionType)
 * @param trigger - The function to trigger
 */
export function useTriggerOnTransactionType(type: WebTransactionType, trigger: () => void) {
  const pendingTransactions = usePendingTransactions()
  const numPendingTransactions = useMemo(
    () => pendingTransactions.filter((tx) => getWebTransactionType(tx.info) === type).length,
    [pendingTransactions, type],
  )
  const prevNumPendingTransactions = usePrevious(numPendingTransactions)

  useEffect(() => {
    if (prevNumPendingTransactions && numPendingTransactions < prevNumPendingTransactions) {
      trigger()
    }
  }, [numPendingTransactions, prevNumPendingTransactions, trigger])
}
