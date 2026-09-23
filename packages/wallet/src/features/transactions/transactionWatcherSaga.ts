/* eslint-disable max-lines */
import { ApolloClient, NormalizedCacheObject } from '@apollo/client'
import { TradeType } from '@uniswap/sdk-core'
import { BigNumber, BigNumberish, providers } from 'ethers'
import { formatEther } from 'ethers/lib/utils'
import { call, cancel, delay, fork, put, race, select, take, takeEvery } from 'typed-redux-saga'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { fetchSwaps } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { SwapStatus } from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FORTransactionDetails } from 'uniswap/src/features/fiatOnRamp/types'
import { getGasPrice } from 'uniswap/src/features/gas/types'
import { findLocalGasStrategy } from 'uniswap/src/features/gas/utils'
import { Experiments, PrivateRpcProperties } from 'uniswap/src/features/gating/experiments'
import { getExperimentValue } from 'uniswap/src/features/gating/hooks'
import { pushNotification, setNotificationStatus } from 'uniswap/src/features/notifications/slice'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import { refetchGQLQueries } from 'uniswap/src/features/portfolio/portfolioUpdates/refetchGQLQueriesSaga'
import {
  FLASHBOTS_DEFAULT_REFUND_PERCENT,
  waitForFlashbotsProtectReceipt,
} from 'uniswap/src/features/providers/FlashbotsRpcProvider'
import { DEFAULT_FLASHBOTS_ENABLED } from 'uniswap/src/features/providers/createEthersProvider'
import {
  MobileAppsFlyerEvents,
  SwapEventName,
  WalletEventName,
} from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent, sendAppsFlyerEvent } from 'uniswap/src/features/telemetry/send'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import {
  makeSelectTransaction,
  selectIncompleteTransactions,
  selectSwapTransactionsCount,
} from 'uniswap/src/features/transactions/selectors'
import {
  addTransaction,
  cancelTransaction,
  forceFetchFiatOnRampTransactions,
  replaceTransaction,
  transactionActions,
  updateTransaction,
  upsertFiatOnRampTransaction,
} from 'uniswap/src/features/transactions/slice'
import {
  getRouteAnalyticsData,
  tradeRoutingToFillType,
} from 'uniswap/src/features/transactions/swap/analytics'
import {
  SwapEventType,
  timestampTracker,
} from 'uniswap/src/features/transactions/swap/utils/SwapEventTimestampTracker'
import {
  isBridge,
  isClassic,
  isUniswapX,
} from 'uniswap/src/features/transactions/swap/utils/routing'
import { toTradingApiSupportedChainId } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import {
  BaseSwapTransactionInfo,
  BridgeTransactionDetails,
  BridgeTransactionInfo,
  FinalizedTransactionDetails,
  OnChainTransactionDetails,
  QueuedOrderStatus,
  TEMPORARY_TRANSACTION_STATUSES,
  TransactionDetails,
  TransactionStatus,
  TransactionType,
  isFinalizedTx,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import i18n from 'uniswap/src/i18n'
import { currencyIdToChain } from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'
import { ONE_SECOND_MS } from 'utilities/src/time/time'
import { fetchFORTransaction } from 'wallet/src/features/fiatOnRamp/api'
import { attemptCancelTransaction } from 'wallet/src/features/transactions/cancelTransactionSaga'
import {
  cancelOnChainTransactionWatch,
  registerOnChainTransactionWatchTask,
} from 'wallet/src/features/transactions/onChainTransactionWatchRegistry'
import { OrderWatcher } from 'wallet/src/features/transactions/orderWatcherSaga'
import { attemptReplaceTransaction } from 'wallet/src/features/transactions/replaceTransactionSaga'
import {
  getDiff,
  getFinalizedTransactionStatus,
  getPercentageError,
  isFORTransaction,
  receiptFromEthersReceipt,
} from 'wallet/src/features/transactions/utils'
import { getProvider } from 'wallet/src/features/wallet/context'
import { selectActiveAccountAddress } from 'wallet/src/features/wallet/selectors'

export const SWAP_STATUS_TO_TX_STATUS: { [key in SwapStatus]: TransactionStatus } = {
  [SwapStatus.PENDING]: TransactionStatus.Pending,
  [SwapStatus.SUCCESS]: TransactionStatus.Success,
  [SwapStatus.NOT_FOUND]: TransactionStatus.Unknown,
  [SwapStatus.FAILED]: TransactionStatus.Failed,
  [SwapStatus.EXPIRED]: TransactionStatus.Expired,
}

const FINALIZED_BRIDGE_SWAP_STATUS = [
  SwapStatus.SUCCESS,
  SwapStatus.FAILED,
  SwapStatus.EXPIRED,
  SwapStatus.NOT_FOUND, // tx not on chain; stop polling and show Unknown
]
const MIN_BRIDGE_WAIT_TIME = ONE_SECOND_MS * 3

export function* transactionWatcher({
  apolloClient,
}: {
  apolloClient: ApolloClient<NormalizedCacheObject>
}) {
  getLogger().debug('transactionWatcherSaga', 'transactionWatcher', 'Starting tx watcher')

  // Start the order watcher to allow off-chain order updates to propagate to watchTransaction
  yield* fork(OrderWatcher.initialize)

  // First, fork off watchers for any incomplete txs that are already in store
  // This allows us to detect completions if a user closed the app before a tx finished
  const incompleteTransactions = yield* select(selectIncompleteTransactions)
  for (const transaction of incompleteTransactions) {
    if (isFORTransaction(transaction)) {
      yield* fork(watchFiatOnRampTransaction, transaction as FORTransactionDetails)
    } else {
      // If the transaction was a queued UniswapX order that never became submitted, update UI to show failure
      const txWithQueue = transaction as { queueStatus?: QueuedOrderStatus }
      if (isUniswapX(transaction) && txWithQueue.queueStatus === QueuedOrderStatus.Waiting) {
        const updatedOrder = {
          ...transaction,
          queueStatus: QueuedOrderStatus.AppClosed,
        } as TransactionDetails
        yield* put(transactionActions.updateTransaction(updatedOrder))
        continue
      }

      yield* fork(watchTransaction, { transaction, apolloClient })
    }
  }

  // Next, start watching for new or updated transactions dispatches
  while (true) {
    const { payload: transaction } = yield* take<ReturnType<typeof addTransaction>>([
      addTransaction.type,
      updateTransaction.type,
    ])
    try {
      if (isFORTransaction(transaction)) {
        yield* fork(watchFiatOnRampTransaction, transaction as FORTransactionDetails)
      } else {
        yield* fork(watchTransaction, { transaction, apolloClient })
      }
    } catch (error) {
      getLogger().error(error, {
        tags: {
          file: 'transactionWatcherSaga',
          function: 'watchTransaction',
        },
        extra: { txHash: transaction.hash },
      })

      yield* put(
        pushNotification({
          type: AppNotificationType.Error,
          address: transaction.from,
          errorMessage: i18n.t('transaction.watcher.error.status'),
        }),
      )
    }
  }
}

export function* fetchUpdatedFORTransaction(
  transaction: FORTransactionDetails,
  forceFetch: boolean,
  activeAccountAddress: Address | null,
) {
  return yield* call(fetchFORTransaction, transaction, forceFetch, activeAccountAddress)
}

export function* watchFiatOnRampTransaction(transaction: FORTransactionDetails) {
  const { id } = transaction
  let forceFetch = false

  getLogger().debug(
    'transactionWatcherSaga',
    'watchFiatOnRampTransaction',
    'Watching for updates for fiat onramp tx:',
    id,
  )

  try {
    while (true) {
      const activeAddress = (yield* select(selectActiveAccountAddress)) as Address | null
      const updatedTransaction = yield* fetchUpdatedFORTransaction(
        transaction,
        forceFetch,
        activeAddress,
      )

      forceFetch = false
      // We've got an invalid response from backend
      if (!updatedTransaction) {
        return
      }

      // Stale transaction, never found on backend
      if (updatedTransaction.status === TransactionStatus.Unknown) {
        yield* call(deleteTransaction, transaction)
        return // stop polling
      }

      // Transaction has been found
      if (
        updatedTransaction.typeInfo.type !== TransactionType.LocalOnRamp &&
        updatedTransaction.typeInfo.type !== TransactionType.LocalOffRamp
      ) {
        getLogger().debug(
          'transactionWatcherSaga',
          'watchFiatOnRampTransaction',
          `Updating transaction with id ${id} from status ${transaction.status} to ${updatedTransaction.status}`,
        )
      }

      // Update transaction
      yield* put(upsertFiatOnRampTransaction(updatedTransaction))

      // Finished transaction
      if (
        updatedTransaction.status === TransactionStatus.Failed ||
        updatedTransaction.status === TransactionStatus.Success
      ) {
        // Show notification badge
        yield* put(setNotificationStatus({ address: transaction.from, hasNotifications: true }))
        return // stop polling
      }

      // at this point, we received a response from backend
      // however, we didn't have enough information to act
      // try again after a waiting period or when we've come back WebView
      const raceResult = yield* race({
        forceFetch: take(forceFetchFiatOnRampTransactions),
        timeout: delay(PollingInterval.Fast),
      })

      if (raceResult.forceFetch) {
        forceFetch = true
      }
    }
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'transactionWatcherSaga', function: 'watchFiatOnRampTransaction' },
    })
  }
}

export function* watchTransaction({
  transaction,
  apolloClient,
}: {
  transaction: TransactionDetails
  apolloClient: ApolloClient<NormalizedCacheObject>
}): Generator<unknown> {
  const { chainId, id, hash } = transaction

  getLogger().debug(
    'transactionWatcherSaga',
    'watchTransaction',
    'Watching for updates for tx:',
    hash,
  )
  const provider = yield* call(getProvider, chainId)
  const options = isUniswapX(transaction) ? undefined : transaction.options
  const timeoutTask = yield* fork(handleTimeout, transaction, apolloClient, provider)

  const { updatedTransaction, cancelTx, replace, invalidated } = yield* race({
    updatedTransaction: call(waitForRemoteUpdate, transaction, provider),
    cancelTx: call(waitForCancellation, chainId, id),
    replace: call(waitForReplacement, chainId, id),
    invalidated: call(waitForTxnInvalidated, chainId, id, options?.request.nonce),
  })

  if (timeoutTask.isRunning()) {
    yield* cancel(timeoutTask)
  }

  // `cancelTx` and `updatedTransaction` conditions apply to both Classic and UniswapX transactions
  if (cancelTx) {
    // reset watcher for the current txn, as it can still be mined (or invalidated by the new txn)
    yield* fork(watchTransaction, { transaction, apolloClient })
    // Cancel the current txn, which submits a new txn on chain and monitored in state
    yield* call(attemptCancelTransaction, transaction, cancelTx)
    return
  }

  if (updatedTransaction) {
    if (isFinalizedTx(updatedTransaction)) {
      // Update the store with tx receipt details
      yield* call(finalizeTransaction, { transaction: updatedTransaction, apolloClient })
      return
    } else {
      yield* put(transactionActions.updateTransaction(updatedTransaction))
      // reset watcher for the current txn, as new statuses can be received for the pending order
      yield* fork(watchTransaction, { transaction: updatedTransaction, apolloClient })
    }
  }

  // `replace` and `invalidated` conditions do not apply to UniswapX orders
  if (isUniswapX(transaction)) {
    return
  }

  if (replace) {
    // Same logic as cancelation, but skip directly to replacement
    yield* fork(watchTransaction, { transaction, apolloClient })
    yield* call(attemptReplaceTransaction, transaction, replace.newTxParams)
    return
  }

  if (invalidated) {
    yield* call(deleteTransaction, transaction)
    // Show popup if invalidated cancelation - was not mined before original txn
    if (transaction.status === TransactionStatus.Cancelling) {
      yield* put(
        pushNotification({
          type: AppNotificationType.Error,
          address: transaction.from,
          errorMessage: i18n.t('transaction.watcher.error.cancel'),
        }),
      )
    }
    return
  }
}

export async function waitForReceipt(
  hash: string,
  provider: providers.Provider,
): Promise<providers.TransactionReceipt | null> {
  const txReceipt = await provider.waitForTransaction(hash)
  if (txReceipt) {
    getLogger().debug(
      'transactionWatcherSaga',
      'waitForTransactionReceipt',
      'Tx receipt received',
      hash,
    )
  }
  return txReceipt
}

function* handleTimeout(
  transaction: TransactionDetails,
  apolloClient: ApolloClient<NormalizedCacheObject>,
  provider: providers.Provider,
) {
  if (
    isUniswapX(transaction) ||
    !transaction.options?.timeoutTimestampMs ||
    !TEMPORARY_TRANSACTION_STATUSES.includes(transaction.status)
  ) {
    return
  }

  const delayToTimeout = transaction.options.timeoutTimestampMs - Date.now()
  if (delayToTimeout > 0) {
    yield* delay(delayToTimeout)
  }

  if (!transaction.options.timeoutLogged) {
    yield* call(logTransactionTimeout, transaction)
    // Mark as logged so we don't log it again
    yield* put(
      transactionActions.updateTransactionWithoutWatch({
        ...transaction,
        options: { ...transaction.options, timeoutLogged: true },
      }),
    )
  }

  const isInvalidated = yield* call(checkIfTransactionInvalidated, transaction, provider)
  if (isInvalidated) {
    const failedTransaction = {
      ...transaction,
      status: TransactionStatus.Failed,
    } as FinalizedTransactionDetails
    yield* call(finalizeTransaction, {
      transaction: failedTransaction,
      apolloClient,
    })
  }
}

/**
 * Checks if a transaction that timed out waiting for receipt is potentially invalidated.
 * A transaction is considered invalidated if:
 * - The provider doesn't know about the transaction (it's not confirmed nor in the mempool)
 * - The next nonce of the account is higher than the nonce of the transaction (the transaction nonce is not valid anymore)
 * @returns true if the transaction is considered invalidated, false otherwise.
 */
export function* checkIfTransactionInvalidated(
  transaction: OnChainTransactionDetails,
  provider: providers.Provider,
): Generator<unknown, boolean> {
  if (transaction.options.request.nonce === undefined || !transaction.hash) {
    // We can't check if the transaction is invalidated
    return false
  }

  const tx = yield* call([provider, provider.getTransaction], transaction.hash)
  if (tx) {
    // Transaction is known to the provider, so it's still valid
    return false
  }

  if (!tx && !transaction.options.submitViaPrivateRpc) {
    // If submitted via public RPC and not found, we can consider it lost/invalidated
    return true
  }

  const requestNonce = BigNumber.from(transaction.options.request.nonce).toNumber()
  const nextNonce = yield* call([provider, provider.getTransactionCount], transaction.from)
  if (nextNonce > requestNonce) {
    // Transaction nonce is not valid anymore, it can't be included in a future block
    return true
  }

  // Transaction could still be around and included in a future block, so we don't consider it invalidated
  return false
}

/**
 * Flashbots transactions won't return a receipt until they're included, and will fail silently.
 * We need to use Flashbots Protect API to get a status update until the tx is included or fails.
 * @see {@link https://protect.flashbots.net/tx/docs}
 */
function* getFlashbotsTransactionStatus(transaction: TransactionDetails, hash: string) {
  try {
    const flashbotsReceipt = yield* call(waitForFlashbotsProtectReceipt, hash)

    switch (flashbotsReceipt.status) {
      case 'FAILED':
        getLogger().warn(
          'transactionWatcherSaga',
          'getFlashbotsTransactionStatus',
          `Flashbots Protect transaction failed with simulation error: ${flashbotsReceipt.simError}`,
          { transaction, flashbotsReceipt },
        )
        return TransactionStatus.Failed
      case 'CANCELLED':
        return TransactionStatus.Canceled
      case 'INCLUDED':
        return TransactionStatus.Success
      case 'UNKNOWN': // Transaction not found by Flashbots Protect, might have been submitted through another provider
      default:
        return undefined
    }
  } catch (error) {
    getLogger().error('Error fetching Flashbots Protect transaction status', {
      tags: {
        file: 'transactionWatcherSaga',
        function: 'getFlashbotsTransactionStatus',
      },
      extra: { transaction, error },
    })
    return undefined
  }
}

export function* waitForRemoteUpdate(
  transaction: TransactionDetails,
  provider: providers.Provider,
) {
  let hash = transaction.hash
  let status = transaction.status

  // For UniswapX orders, we need to wait for the order to be filled before we can get the hash
  if (isUniswapX(transaction) && transaction.orderHash && transaction.queueStatus) {
    const updatedOrder = yield* call(
      OrderWatcher.waitForOrderStatus,
      transaction.orderHash,
      transaction.queueStatus,
    )
    hash = updatedOrder.hash
    status = updatedOrder.status

    // Return early if a new status is received, but no hash is provided (meaning the order is not filled)
    if (!updatedOrder.hash) {
      return updatedOrder
    }
  }

  if (
    (isBridge(transaction) || isClassic(transaction)) &&
    !transaction.options?.rpcSubmissionTimestampMs
  ) {
    // Transaction was not submitted yet, ignore it for now
    // Once it's submitted, it'll be updated and the watcher will pick it up
    return undefined
  }

  // At this point, the tx should either be a classic / bridge tx or a filled order, both of which have hashes
  if (!hash) {
    getLogger().error(new Error('Watching for tx with no hash'), {
      tags: {
        file: 'transactionWatcherSaga',
        function: 'watchTransaction',
      },
      extra: { transaction },
    })
    return undefined
  }

  if (isClassic(transaction) && transaction.options?.submitViaPrivateRpc) {
    const flashbotsStatus = yield* call(getFlashbotsTransactionStatus, transaction, hash)
    if (
      flashbotsStatus === TransactionStatus.Failed ||
      flashbotsStatus === TransactionStatus.Canceled
    ) {
      // Status is final and we won't get a receipt from ethers. Return early and finalize the transaction
      return { ...transaction, status: flashbotsStatus }
    }
  }

  const ethersReceipt = yield* call(waitForReceipt, hash, provider)
  if (!ethersReceipt) {
    return undefined
  }
  const receipt = receiptFromEthersReceipt(ethersReceipt)
  const nativeCurrency = NativeCurrency.onChain(transaction.chainId)

  const networkFee = {
    quantity: formatEther(ethersReceipt.effectiveGasPrice.mul(ethersReceipt.gasUsed)),
    tokenSymbol: nativeCurrency.symbol,
    tokenAddress: nativeCurrency.address,
    chainId: transaction.chainId,
  }

  if (
    isBridge(transaction) &&
    getFinalizedTransactionStatus(transaction.status, ethersReceipt?.status) ===
      TransactionStatus.Success
  ) {
    // Only the send part was successful, wait for receive part to be confirmed on chain.
    // Bridge swaps become non-cancellable after the send transaction is confirmed on chain.
    if (!transaction.sendConfirmed) {
      const updatedTransaction: BridgeTransactionDetails = {
        ...transaction,
        sendConfirmed: true,
        networkFee,
      }
      yield* put(transactionActions.updateTransaction(updatedTransaction))
      // Updating the transaction will trigger a new watch.
      // Return undefined to break out of the current watcher.
      return undefined
    }

    // Send part was successful, poll for bridging status from BE
    status = yield* call(waitForBridgingStatus, transaction)
  }

  // Classic transaction status is based on receipt, while UniswapX status is based backend response.
  if (isClassic(transaction)) {
    status = getFinalizedTransactionStatus(transaction.status, ethersReceipt?.status)
  }

  return { ...transaction, status, receipt, hash, networkFee }
}

function* waitForBridgingStatus(transaction: TransactionDetails) {
  const txHash = transaction.hash
  const chainId = toTradingApiSupportedChainId(transaction.chainId)

  if (!txHash || !chainId) {
    return TransactionStatus.Unknown
  }

  let swapStatus: SwapStatus | undefined
  const initialPollIntervalMs = 500
  const maxRetries = 10 // 500 ms, 1 second, 2 seconds...
  const backoffFactor = 2 // Each retry will double the wait time

  let pollIndex = 0
  yield* delay(MIN_BRIDGE_WAIT_TIME) // Wait minimum of 3 seconds before polling
  while (pollIndex < maxRetries) {
    const currentPollInterval = initialPollIntervalMs * Math.pow(backoffFactor, pollIndex)
    getLogger().debug(
      'transactionWatcherSaga',
      `[${txHash}] waitForBridgingStatus`,
      'polling for status',
      {
        pollIndex,
        currentPollInterval,
      },
    )
    yield* delay(currentPollInterval)

    const data = yield* call(fetchSwaps, {
      txHashes: [txHash],
      chainId,
    })

    const currentSwapStatus = data.swaps?.[0]?.status
    getLogger().debug(
      'transactionWatcherSaga',
      `[${txHash}] waitForBridgingStatus`,
      'currentSwapStatus:',
      currentSwapStatus,
    )
    if (currentSwapStatus && FINALIZED_BRIDGE_SWAP_STATUS.includes(currentSwapStatus)) {
      swapStatus = currentSwapStatus
      break
    }

    // Check if the redux store has been updated with a new status
    const selectTransactionById = yield* call(makeSelectTransaction)
    const updatedTransaction = yield* select(selectTransactionById, {
      address: transaction.from,
      chainId: transaction.chainId,
      txId: transaction.id,
    })

    if (
      updatedTransaction &&
      updatedTransaction.status !== TransactionStatus.Pending &&
      updatedTransaction.typeInfo.type === TransactionType.Bridge
    ) {
      getLogger().debug(
        'transactionWatcherSaga',
        `[${transaction.id}] waitForBridgingStatus`,
        'Local update found: ',
        updatedTransaction.status,
      )
      return updatedTransaction?.status
    }

    pollIndex++
  }
  getLogger().debug(
    'transactionWatcherSaga',
    `[${transaction.id}] waitForBridgingStatus`,
    'final swapStatus:',
    swapStatus,
  )
  // If we didn't get a status after polling, assume it's failed
  return swapStatus ? SWAP_STATUS_TO_TX_STATUS[swapStatus] : TransactionStatus.Failed
}

function* waitForCancellation(chainId: UniverseChainId, id: string) {
  while (true) {
    const { payload } = yield* take<ReturnType<typeof cancelTransaction>>(cancelTransaction.type)
    if (payload.cancelRequest && payload.chainId === chainId && payload.id === id) {
      return payload.cancelRequest
    }
  }
}

function* waitForReplacement(chainId: UniverseChainId, id: string) {
  while (true) {
    const { payload } = yield* take<ReturnType<typeof replaceTransaction>>(replaceTransaction.type)
    if (payload.chainId === chainId && payload.id === id) {
      return payload
    }
  }
}

/**
 * Monitor for transactions with the same nonce as the current transaction. If any duplicate is finalized, it means
 * the current transaction has been invalidated and wont be picked up on chain.
 */
export function* waitForTxnInvalidated(
  chainId: UniverseChainId,
  id: string,
  nonce: BigNumberish | undefined,
) {
  yield* race({
    sameNonceFinalized: call(waitForSameNonceFinalized, chainId, id, nonce),
    bridgeSendCompleted: call(waitForBridgeSendCompleted, chainId, id, nonce),
  })

  return true
}

export function* waitForSameNonceFinalized(
  chainId: UniverseChainId,
  id: string,
  nonce: BigNumberish | undefined,
) {
  while (true) {
    const { payload } = yield* take<ReturnType<typeof transactionActions.finalizeTransaction>>(
      transactionActions.finalizeTransaction.type,
    )

    if (
      !isUniswapX(payload) && // UniswapX transactions are submitted by a filler, so they cannot invalidate a transaction sent by a user.
      'options' in payload &&
      payload.options &&
      payload.chainId === chainId &&
      payload.id !== id &&
      payload.options.request.nonce === nonce
    ) {
      return true
    }
  }
}

/**
 * When we're canceling a bridge tx, we should invalidate the cancel tx as soon as the send part
 * of the bridge is confirmed on chain, instead of waiting for the full completion of the bridge.
 */
export function* waitForBridgeSendCompleted(
  chainId: UniverseChainId,
  id: string,
  nonce: BigNumberish | undefined,
) {
  while (true) {
    const { payload } = yield* take<ReturnType<typeof transactionActions.updateTransaction>>(
      transactionActions.updateTransaction.type,
    )

    if (
      isBridge(payload) &&
      'sendConfirmed' in payload &&
      payload.sendConfirmed &&
      'chainId' in payload &&
      payload.chainId === chainId &&
      'id' in payload &&
      payload.id !== id &&
      'options' in payload &&
      payload.options &&
      payload.options.request.nonce === nonce
    ) {
      return true
    }
  }
}

/**
 * Swap / bridge finalize analytics. Returns true when the caller must stop (same early-exit as legacy inline).
 */
function logSwapBridgeFinalizeAnalytics(
  actionData: ReturnType<typeof transactionActions.finalizeTransaction>,
): boolean {
  const { payload } = actionData
  const { hash, chainId, addedTime, from, typeInfo, receipt, status, transactionOriginType } =
    payload
  const { gasUsed, effectiveGasPrice, confirmedTime } = receipt ?? {}
  const { type } = typeInfo

  if (type !== TransactionType.Swap && type !== TransactionType.Bridge) {
    return false
  }

  const routeTypeInfo = typeInfo as BaseSwapTransactionInfo | BridgeTransactionInfo
  const { quoteId, gasUseEstimate, inputCurrencyId, outputCurrencyId, transactedUSDValue } =
    routeTypeInfo

  const swapTypeInfo =
    type === TransactionType.Swap ? (routeTypeInfo as BaseSwapTransactionInfo) : undefined
  const swapProperties = swapTypeInfo
    ? {
        tradeType:
          swapTypeInfo.tradeType === TradeType.EXACT_INPUT ? 'EXACT_INPUT' : 'EXACT_OUTPUT',
        slippageTolerance: swapTypeInfo.slippageTolerance,
        route: swapTypeInfo.routeString,
        protocol: swapTypeInfo.protocol,
        simulation_failure_reasons: swapTypeInfo.simulationFailureReasons,
      }
    : undefined

  const bridgeProperties = {
    chain_id_in: chainId,
    chain_id_out:
      (type === TransactionType.Bridge && currencyIdToChain(routeTypeInfo.outputCurrencyId)) ||
      chainId,
  }

  const baseProperties = {
    routing: tradeRoutingToFillType({ routing: payload.routing, indicative: false }),
    hash,
    transactionOriginType,
    address: from,
    chain_id: chainId,
    added_time: addedTime,
    confirmed_time: confirmedTime,
    gas_used: gasUsed,
    effective_gas_price: effectiveGasPrice,
    inputCurrencyId,
    outputCurrencyId,
    gasUseEstimate,
    quoteId,
    submitViaPrivateRpc: isUniswapX(payload)
      ? false
      : 'options' in payload && payload.options
      ? payload.options.submitViaPrivateRpc
      : false,
    transactedUSDValue,
    ...swapProperties,
    ...bridgeProperties,
    ...getRouteAnalyticsData(payload),
  }

  if (isUniswapX(payload)) {
    const { orderHash } = payload
    // All local uniswapx swaps should be tracked in redux with an orderHash .
    if (!orderHash) {
      getLogger().error(new Error('Attempting to log uniswapx swap event without a orderHash'), {
        tags: {
          file: 'transactionWatcherSaga',
          function: 'logTransactionEvent',
        },
        extra: { payload },
      })
      return true
    }
    if (status === TransactionStatus.Success) {
      const properties = { ...baseProperties, order_hash: orderHash, hash }
      logSwapSuccess(properties)
    } else {
      const properties = { ...baseProperties, order_hash: orderHash }
      sendAnalyticsEvent(SwapEventName.SWAP_TRANSACTION_FAILED, properties)
    }
  } else {
    // All successful classic swaps should be tracked in redux with a tx hash.
    if (status !== TransactionStatus.Failed && !hash) {
      getLogger().error(new Error('Attempting to log swap event without a hash'), {
        tags: {
          file: 'transactionWatcherSaga',
          function: 'logTransactionEvent',
        },
        extra: { payload },
      })
      return true
    }

    if (status === TransactionStatus.Success) {
      logSwapSuccess({ ...baseProperties, hash })
    } else {
      // Log to amplitude
      sendAnalyticsEvent(SwapEventName.SWAP_TRANSACTION_FAILED, { ...baseProperties, hash })
      // Log to datadog
      if (type === TransactionType.Swap && status === TransactionStatus.Failed) {
        getLogger().warn('swapFlowLoggers', 'logSwapFinalized', 'Onchain Swap Failure', {
          hash,
          chainId,
          quoteId,
          inputCurrencyId,
          outputCurrencyId,
          gasUsed,
          gasUseEstimate,
        })
      }
    }
  }
  return false
}

/**
 * Send analytics events for finalized transactions
 */
export function logTransactionEvent(
  actionData: ReturnType<typeof transactionActions.finalizeTransaction>,
): void {
  const { payload } = actionData
  const { chainId, typeInfo } = payload
  const { type } = typeInfo

  // Send analytics event for swap success and failure
  if (type === TransactionType.Swap || type === TransactionType.Bridge) {
    if (logSwapBridgeFinalizeAnalytics(actionData)) {
      return
    }
  }

  // Log metrics for confirmed transfers
  if (type === TransactionType.Send) {
    const { tokenAddress, recipient: toAddress, currencyAmountUSD } = typeInfo

    const amountUSD = currencyAmountUSD ? parseFloat(currencyAmountUSD?.toFixed(2)) : undefined

    sendAnalyticsEvent(WalletEventName.TransferCompleted, {
      chainId,
      tokenAddress: tokenAddress as Address,
      toAddress: toAddress as Address,
      amountUSD,
    })
  }

  maybeLogGasEstimateAccuracy(payload)
}

export function logTransactionTimeout(transaction: TransactionDetails) {
  const flashbotsEnabled = getExperimentValue<
    Experiments.PrivateRpc,
    PrivateRpcProperties,
    boolean
  >(Experiments.PrivateRpc, PrivateRpcProperties.FlashbotsEnabled, DEFAULT_FLASHBOTS_ENABLED)

  const flashbotsRefundPercent = getExperimentValue<
    Experiments.PrivateRpc,
    PrivateRpcProperties,
    number
  >(Experiments.PrivateRpc, PrivateRpcProperties.RefundPercent, FLASHBOTS_DEFAULT_REFUND_PERCENT)

  sendAnalyticsEvent(WalletEventName.PendingTransactionTimeout, {
    use_flashbots: flashbotsEnabled,
    flashbots_refund_percent: flashbotsRefundPercent,
    chain_id: transaction.chainId,
    tx_hash: transaction.hash,
    address: transaction.from,
    private_rpc: (isClassic(transaction) && transaction.options.submitViaPrivateRpc) ?? false,
  })

  getLogger().warn('transactionWatcherSaga', 'logTransactionTimeout', 'Transaction timed out', {
    chain_id: transaction.chainId,
    flashbots_enabled: flashbotsEnabled,
    flashbots_refund_percent: flashbotsRefundPercent,
    transaction,
    address: transaction.from,
  })
}

function maybeLogGasEstimateAccuracy(transaction: TransactionDetails) {
  const { gasEstimates } = transaction.typeInfo
  if (!gasEstimates) {
    return
  }

  const currentTimeMs = Date.now()
  const transactionGasLimit =
    'options' in transaction ? transaction.options.request.gasLimit : undefined
  const userSubmissionTimestampMs =
    'options' in transaction ? transaction.options.userSubmissionTimestampMs : undefined
  const rpcSubmissionTimestampMs =
    'options' in transaction ? transaction.options.rpcSubmissionTimestampMs : undefined
  const rpcSubmissionDelayMs =
    'options' in transaction ? transaction.options.rpcSubmissionDelayMs : undefined
  const completionDelayMs =
    'options' in transaction ? transaction.options.currentBlockFetchDelayMs : undefined
  const blockSubmitted = 'options' in transaction ? transaction.options.blockSubmitted : undefined
  const out_of_gas =
    !!transaction.receipt &&
    !!transactionGasLimit &&
    transaction.status === TransactionStatus.Failed &&
    BigNumber.from(transactionGasLimit).toString() === transaction.receipt?.gasUsed.toString()
  const timed_out =
    !transaction.receipt &&
    'options' in transaction &&
    !!transaction.options.timeoutTimestampMs &&
    currentTimeMs > transaction.options.timeoutTimestampMs

  for (const estimate of [gasEstimates.activeEstimate, ...(gasEstimates.shadowEstimates || [])]) {
    const gasUseDiff = getDiff(estimate.gasLimit, transaction.receipt?.gasUsed)
    const gasPriceDiff = getDiff(getGasPrice(estimate), transaction.receipt?.effectiveGasPrice)
    const localGasStrategy = findLocalGasStrategy(
      estimate,
      transaction.typeInfo.type === TransactionType.Swap ? 'swap' : 'general',
    )

    sendAnalyticsEvent(WalletEventName.GasEstimateAccuracy, {
      tx_hash: transaction.hash,
      transaction_type: transaction.typeInfo.type,
      chain_id: transaction.chainId,
      final_status: transaction.status,
      time_to_confirmed_ms: getDiff(currentTimeMs, rpcSubmissionTimestampMs),
      blocks_to_confirmed: getDiff(transaction.receipt?.blockNumber, blockSubmitted),
      user_experienced_delay_ms: getDiff(currentTimeMs, userSubmissionTimestampMs),
      send_to_confirmation_delay_ms: getDiff(
        transaction.receipt?.confirmedTime,
        rpcSubmissionTimestampMs,
      ),
      rpc_submission_delay_ms: rpcSubmissionDelayMs,
      current_block_fetch_delay_ms: completionDelayMs,
      gas_use_diff: gasUseDiff,
      gas_use_diff_percentage: getPercentageError(gasUseDiff, estimate.gasLimit),
      gas_used: transaction.receipt?.gasUsed,
      gas_price_diff: gasPriceDiff,
      gas_price_diff_percentage: getPercentageError(gasPriceDiff, getGasPrice(estimate)),
      gas_price: transaction.receipt?.effectiveGasPrice,
      max_priority_fee_per_gas:
        'maxPriorityFeePerGas' in estimate ? estimate.maxPriorityFeePerGas : undefined,
      out_of_gas,
      private_rpc: isClassic(transaction)
        ? transaction.options.submitViaPrivateRpc ?? false
        : false,
      is_shadow: estimate !== gasEstimates.activeEstimate,
      name: localGasStrategy?.conditions.name,
      display_limit_inflation_factor: localGasStrategy?.strategy.displayLimitInflationFactor,
      timed_out,
    })
  }
}

export function* finalizeTransaction({
  apolloClient,
  transaction,
}: {
  apolloClient: ApolloClient<NormalizedCacheObject>
  transaction: FinalizedTransactionDetails
}) {
  yield* put(transactionActions.finalizeTransaction(transaction))

  // Flip status to true so we can render Notification badge on home
  yield* put(setNotificationStatus({ address: transaction.from, hasNotifications: true }))
  // Refetch data when a local tx has confirmed
  const activeAddress = yield* select(selectActiveAccountAddress)
  yield* refetchGQLQueries({
    transaction,
    apolloClient,
    activeAddress,
  })

  if (
    transaction.typeInfo.type === TransactionType.Swap ||
    transaction.typeInfo.type === TransactionType.Bridge
  ) {
    const hasDoneOneSwap = (yield* select(selectSwapTransactionsCount)) === 1
    if (hasDoneOneSwap) {
      // Only log event if it's a user's first ever swap
      // TODO: Add $ amount to swap event once transaction type supports it
      yield* call(sendAppsFlyerEvent, MobileAppsFlyerEvents.SwapCompleted)
    }
  }
}

/**
 * Delete transaction from state. Should be called when a transaction should no longer
 * be monitored. Often used when txn is replaced or cancelled.
 * @param transaction txn to delete from state
 */
export function* deleteTransaction(transaction: TransactionDetails) {
  yield* put(
    transactionActions.deleteTransaction({
      address: transaction.from,
      id: transaction.id,
      chainId: transaction.chainId,
    }),
  )
}

export function* startOnChainTransactionWatch({
  transaction,
  apolloClient,
}: {
  transaction: TransactionDetails
  apolloClient: ApolloClient<NormalizedCacheObject>
}): Generator<unknown, void> {
  yield* cancelOnChainTransactionWatch(transaction.from, transaction.chainId, transaction.id)
  const task = yield* fork(watchTransaction, { transaction, apolloClient })
  registerOnChainTransactionWatchTask(transaction.from, transaction.chainId, transaction.id, task)
}

export * from 'wallet/src/features/transactions/transactionWatcherReceiptPoll'

export function* watchTransactionEvents() {
  // Watch for finalized transactions to send analytics events
  yield* takeEvery(transactionActions.finalizeTransaction.type, logTransactionEvent)
}

export function logSwapSuccess(
  analyticsProps: Parameters<
    typeof sendAnalyticsEvent<SwapEventName.SWAP_TRANSACTION_COMPLETED>
  >[1],
) {
  const hasSetSwapSuccess = timestampTracker.hasTimestamp(SwapEventType.FirstSwapSuccess)
  const elapsedTime = timestampTracker.setElapsedTime(SwapEventType.FirstSwapSuccess)

  sendAnalyticsEvent(SwapEventName.SWAP_TRANSACTION_COMPLETED, {
    ...analyticsProps,
    // We only log the time-to-swap metric for the first swap of a session,
    // so if it was previously set we log undefined here.
    time_to_swap: hasSetSwapSuccess ? undefined : elapsedTime,
    time_to_swap_since_first_input: hasSetSwapSuccess
      ? undefined
      : timestampTracker.getElapsedTime(
          SwapEventType.FirstSwapSuccess,
          SwapEventType.FirstSwapAction,
        ),
  })
}
