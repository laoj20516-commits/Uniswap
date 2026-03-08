import { useEffect, useState } from 'react'
import { usePendingTransactions } from 'state/transactions/hooks'
import { getWebTransactionType, WebTransactionType } from 'state/transactions/types'

export function useLpIncentivesTransactionState() {
  const [isPendingTransaction, setIsPendingTransaction] = useState(false)
  const pendingTransactions = usePendingTransactions()

  useEffect(() => {
    const hasPendingClaim = pendingTransactions.some(
      (tx) => getWebTransactionType(tx.info) === WebTransactionType.LP_INCENTIVES_CLAIM_REWARDS,
    )

    setIsPendingTransaction(hasPendingClaim)
  }, [pendingTransactions])

  return isPendingTransaction
}
