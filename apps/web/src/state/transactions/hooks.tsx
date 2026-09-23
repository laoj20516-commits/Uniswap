import { BigNumber } from '@ethersproject/bignumber'
import type { TransactionResponse } from '@ethersproject/providers'
import { Token } from '@uniswap/sdk-core'
import { useAccount } from 'hooks/useAccount'
import { useCallback, useEffect, useMemo } from 'react'
import { useAppDispatch, useAppSelector } from 'state/hooks'
import {
  addTransaction,
  cancelTransaction,
  LocalWebTransactionState,
  removeTransaction,
} from 'state/transactions/reducer'
import {
  getWebTransactionType,
  PendingTransactionDetails,
  TransactionDetails,
  TransactionInfo,
  WebTransactionType,
} from 'state/transactions/types'
import { isConfirmedTx, isPendingTx } from 'state/transactions/utils'
import { ALL_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import { usePrevious } from 'utilities/src/react/hooks'

/**
 * Production hardening: UniswapX / quote `swapper` casing can differ from wagmi checksummed
 * `account.address`. ActivityPopup `useTransaction` must still resolve the local tx bucket.
 */
function findAccountTransactions(
  state: LocalWebTransactionState,
  address: string,
): LocalWebTransactionState[string] | undefined {
  const direct = state[address]
  if (direct) {
    return direct
  }
  const normalized = address.toLowerCase()
  for (const [account, byChain] of Object.entries(state)) {
    if (account.toLowerCase() === normalized) {
      return byChain
    }
  }
  return undefined
}

// helper that can take a ethers library transaction response and add it to the list of transactions
export function useTransactionAdder(): (
  response: TransactionResponse,
  info: TransactionInfo,
  deadline?: number,
) => void {
  const account = useAccount()
  const dispatch = useAppDispatch()

  return useCallback(
    (response: TransactionResponse, info: TransactionInfo, deadline?: number) => {
      if (account.status !== 'connected' || !account.chainId) {
        return
      }

      const { hash, nonce, chainId: responseChainId } = response
      if (!hash) {
        throw Error('No transaction hash found.')
      }
      // Prefer the submitted response chain (ethers `TransactionResponse.chainId`); fall back to wallet chain.
      const chainId = (
        Number.isFinite(responseChainId) ? responseChainId : account.chainId
      ) as UniverseChainId
      dispatch(addTransaction({ hash, from: account.address, info, chainId, nonce, deadline }))
    },
    [account.address, account.chainId, account.status, dispatch],
  )
}

export function useTransactionRemover() {
  const account = useAccount()
  const dispatch = useAppDispatch()

  return useCallback(
    (hash: string) => {
      if (account.status !== 'connected' || !account.chainId) {
        return
      }

      dispatch(
        removeTransaction({
          account: account.address,
          chainId: account.chainId,
          hash,
        }),
      )
    },
    [account.address, account.chainId, account.status, dispatch],
  )
}

export function useTransactionCanceller() {
  const account = useAccount()
  const dispatch = useAppDispatch()

  return useCallback(
    (hash: string, chainId: number, cancelHash: string) => {
      if (account.status !== 'connected' || !account.address) {
        return
      }
      dispatch(
        cancelTransaction({
          account: account.address,
          hash,
          chainId,
          cancelHash,
        }),
      )
    },
    [account.address, account.status, dispatch],
  )
}

export function useMultichainTransactions(): [TransactionDetails, UniverseChainId][] {
  const account = useAccount()
  const state = useAppSelector((state) => state.localWebTransactions)

  return useMemo(() => {
    if (account.status !== 'connected' || !account.address) {
      return []
    }
    const byAccount = findAccountTransactions(state, account.address)
    if (!byAccount) {
      return []
    }
    return ALL_CHAIN_IDS.flatMap((chainId) =>
      byAccount[chainId]
        ? Object.values(byAccount[chainId]).map(
            (tx): [TransactionDetails, UniverseChainId] => [tx, chainId],
          )
        : [],
    )
  }, [account.address, account.status, state])
}

// returns all the transactions for the current chain
function useAllTransactions(): { [txHash: string]: TransactionDetails } {
  const account = useAccount()
  const state = useAppSelector((state) => state.localWebTransactions)

  return useMemo(() => {
    if (account.status !== 'connected' || !account.address || !account.chainId) {
      return {}
    }
    const byAccount = findAccountTransactions(state, account.address)
    return byAccount?.[account.chainId] ?? {}
  }, [account.address, account.chainId, account.status, state])
}

function findTransactionByHash(
  byHash: { [txHash: string]: TransactionDetails } | undefined,
  transactionHash: string,
): TransactionDetails | undefined {
  if (!byHash) {
    return undefined
  }
  const direct = byHash[transactionHash]
  if (direct) {
    return direct
  }
  const lower = transactionHash.toLowerCase()
  if (byHash[lower]) {
    return byHash[lower]
  }
  const matchKey = Object.keys(byHash).find((key) => key.toLowerCase() === lower)
  return matchKey ? byHash[matchKey] : undefined
}

/**
 * Looks up a local tx by hash. Prefer `chainId` when known (ActivityPopup must not depend on the
 * wallet's *current* chain alone — users may switch chains before Confirmed toast mounts).
 */
export function useTransaction(
  transactionHash?: string,
  chainId?: UniverseChainId,
): TransactionDetails | undefined {
  const account = useAccount()
  const state = useAppSelector((state) => state.localWebTransactions)
  const currentChainTransactions = useAllTransactions()

  return useMemo(() => {
    if (!transactionHash) {
      return undefined
    }
    if (account.status !== 'connected' || !account.address) {
      return findTransactionByHash(currentChainTransactions, transactionHash)
    }
    const byAccount = findAccountTransactions(state, account.address)
    if (!byAccount) {
      return findTransactionByHash(currentChainTransactions, transactionHash)
    }
    const preferredChainId = chainId ?? account.chainId
    if (preferredChainId !== undefined) {
      const onPreferred = findTransactionByHash(byAccount[preferredChainId], transactionHash)
      if (onPreferred) {
        return onPreferred
      }
    }
    for (const id of ALL_CHAIN_IDS) {
      const found = findTransactionByHash(byAccount[id], transactionHash)
      if (found) {
        return found
      }
    }
    return undefined
  }, [
    account.address,
    account.chainId,
    account.status,
    chainId,
    currentChainTransactions,
    state,
    transactionHash,
  ])
}

export function useIsTransactionPending(transactionHash?: string): boolean {
  const transactions = useAllTransactions()

  if (!transactionHash || !transactions[transactionHash]) {
    return false
  }

  return isPendingTx(transactions[transactionHash])
}

export function useIsTransactionConfirmed(transactionHash?: string): boolean {
  const transactions = useAllTransactions()

  if (!transactionHash || !transactions[transactionHash]) {
    return false
  }

  return isConfirmedTx(transactions[transactionHash])
}

/**
 * Returns whether a transaction happened in the last day (86400 seconds * 1000 milliseconds / second)
 * @param tx to check for recency
 */
function isTransactionRecent(tx: TransactionDetails): boolean {
  return new Date().getTime() - tx.addedTime < 86_400_000
}

function usePendingApprovalAmount(token?: Token, spender?: string): BigNumber | undefined {
  const allTransactions = useAllTransactions()
  return useMemo(() => {
    if (typeof token?.address !== 'string' || typeof spender !== 'string') {
      return undefined
    }

    // eslint-disable-next-line guard-for-in
    for (const txHash in allTransactions) {
      const tx = allTransactions[txHash]
      if (!tx || isConfirmedTx(tx) || getWebTransactionType(tx.info) !== WebTransactionType.APPROVAL) {
        continue
      }
      const info = tx.info as { spender?: string; tokenAddress?: string; amount?: string }
      if (
        info.spender === spender &&
        info.tokenAddress === token.address &&
        isTransactionRecent(tx)
      ) {
        return BigNumber.from(info.amount ?? 0)
      }
    }
    return undefined
  }, [allTransactions, spender, token?.address])
}

// returns whether a token has a pending approval transaction
export function useHasPendingApproval(token?: Token, spender?: string): boolean {
  return usePendingApprovalAmount(token, spender)?.gt(0) ?? false
}

export function useHasPendingRevocation(token?: Token, spender?: string): boolean {
  return usePendingApprovalAmount(token, spender)?.eq(0) ?? false
}

export function usePendingTransactions(): PendingTransactionDetails[] {
  const allTransactions = useAllTransactions()

  return useMemo(
    () =>
      Object.values(allTransactions).filter(
        (tx): tx is PendingTransactionDetails => isPendingTx(tx),
      ),
    [allTransactions],
  )
}

function usePendingLPTransactions(): PendingTransactionDetails[] {
  const allTransactions = useAllTransactions()

  return useMemo(
    () =>
      Object.values(allTransactions).filter(
        (tx): tx is PendingTransactionDetails =>
          isPendingTx(tx) &&
          [
            WebTransactionType.INCREASE_LIQUIDITY,
            WebTransactionType.DECREASE_LIQUIDITY,
            WebTransactionType.CREATE_POSITION,
            WebTransactionType.MIGRATE_LIQUIDITY_V3_TO_V4,
            WebTransactionType.COLLECT_FEES,
          ].includes(getWebTransactionType(tx.info)),
      ),
    [allTransactions],
  )
}

export function usePendingLPTransactionsChangeListener(callback: () => void) {
  const pendingLPTransactions = usePendingLPTransactions()
  const previousPendingCount = usePrevious(pendingLPTransactions.length)
  useEffect(() => {
    if (pendingLPTransactions.length !== previousPendingCount) {
      callback()
    }
  }, [pendingLPTransactions, callback, previousPendingCount])
}
