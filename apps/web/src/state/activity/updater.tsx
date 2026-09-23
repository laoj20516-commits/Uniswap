import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { DEFAULT_TXN_DISMISS_MS, L2_TXN_DISMISS_MS } from 'constants/misc'
import { useCallback } from 'react'
import { usePollPendingBatchTransactions } from 'state/activity/polling/batch'
import { usePollPendingBridgeTransactions } from 'state/activity/polling/bridge'
import { usePollPendingOrders } from 'state/activity/polling/orders'
import { usePollPendingTransactions } from 'state/activity/polling/transactions'
import {
  ActivityUpdate,
  BatchTransactionUpdate,
  isBatchTransactionUpdate,
  OnActivityUpdate,
} from 'state/activity/types'
import { useAppDispatch } from 'state/hooks'
import { updateSignature } from 'state/signatures/reducer'
import { SignatureType } from 'state/signatures/types'
import {
  addTransaction,
  applyTransactionHashToBatch,
  confirmBridgeDeposit,
  finalizeTransaction,
} from 'state/transactions/reducer'
import { getWebTransactionType, WebTransactionType } from 'state/transactions/types'
import { logSwapFinalized, logUniswapXSwapFinalized } from 'tracing/swapFlowLoggers'
import { UniswapXOrderStatus } from 'types/uniswapx'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { isL2ChainId } from 'uniswap/src/features/chains/utils'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'

export function ActivityStateUpdater() {
  const onActivityUpdate = useOnActivityUpdate()
  return (
    <>
      {/* The polling updater is present to update activity states for chains that are not supported by the subscriptions service. */}
      <PollingActivityStateUpdater onActivityUpdate={onActivityUpdate} />
    </>
  )
}

function PollingActivityStateUpdater({ onActivityUpdate }: { onActivityUpdate: OnActivityUpdate }) {
  usePollPendingTransactions(onActivityUpdate)
  usePollPendingBatchTransactions(onActivityUpdate)
  usePollPendingBridgeTransactions(onActivityUpdate)
  usePollPendingOrders(onActivityUpdate)
  return null
}

/**
 * Applies the chain tx hash to the batch record when a batched transaction is confirmed.
 * Only runs when the activity is a batch transaction update and update includes a hash.
 */
function handleBatchTransactionUpdate(
  activity: BatchTransactionUpdate,
  updateHash: string,
  dispatch: ReturnType<typeof useAppDispatch>,
): void {
  dispatch(
    applyTransactionHashToBatch({
      account: activity.original.from,
      batchId: activity.original.batchInfo.batchId,
      chainId: activity.chainId,
      hash: updateHash,
    }),
  )
}

function useOnActivityUpdate(): OnActivityUpdate {
  const dispatch = useAppDispatch()
  const analyticsContext = useTrace()

  return useCallback(
    (activity: ActivityUpdate) => {
      const popupDismissalTime = isL2ChainId(activity.chainId)
        ? L2_TXN_DISMISS_MS
        : DEFAULT_TXN_DISMISS_MS
      if (activity.type === 'transaction') {
        const { chainId, original, update } = activity

        // Batch: apply chain hash to batch record when we get the confirmed hash (WEB-7631)
        if (isBatchTransactionUpdate(activity) && update.hash) {
          handleBatchTransactionUpdate(activity, update.hash, dispatch)
        }

        const hash = update.hash ?? original.hash

        // If a bridging deposit transaction is successful, we update `depositConfirmed`but keep activity pending until the cross-chain bridge transaction confirm in bridge.ts
        if (
          getWebTransactionType(original.info) === WebTransactionType.BRIDGE &&
          !('depositConfirmed' in original.info && original.info.depositConfirmed) &&
          update.status === TransactionStatus.Confirmed
        ) {
          dispatch(confirmBridgeDeposit({ account: original.from, chainId, hash, ...update }))
          return
        }

        dispatch(finalizeTransaction({ account: original.from, chainId, hash, ...update }))

        const batchId = original.batchInfo?.batchId

        const displayType = getWebTransactionType(original.info)
        if (displayType === WebTransactionType.SWAP) {
          logSwapFinalized(
            hash,
            batchId,
            chainId,
            chainId,
            analyticsContext,
            update.status,
            WebTransactionType.SWAP,
          )
        } else if (displayType === WebTransactionType.BRIDGE && 'inputChainId' in original.info) {
          const bridgeInfo = original.info as { inputChainId?: number; outputChainId?: number }
          logSwapFinalized(
            hash,
            batchId,
            bridgeInfo.inputChainId ?? chainId,
            bridgeInfo.outputChainId ?? chainId,
            analyticsContext,
            update.status,
            WebTransactionType.BRIDGE,
          )
        }

        // Dismiss pending toast keyed by the same hash so Confirmed toast can mount (registry replaces).
        if (isBatchTransactionUpdate(activity)) {
          popupRegistry.removePopup(original.hash)
        } else {
          popupRegistry.removePopup(hash)
        }

        // Bridge tx: show bridge-specific popup (origin → target chain); otherwise generic transaction popup
        if (displayType === WebTransactionType.BRIDGE && 'inputChainId' in original.info) {
          const bridgeInfo = original.info as { inputChainId?: number; outputChainId?: number }
          popupRegistry.addPopup(
            {
              type: PopupType.Bridge,
              inputChainId: bridgeInfo.inputChainId ?? chainId,
              outputChainId: bridgeInfo.outputChainId ?? chainId,
            },
            hash,
            popupDismissalTime,
          )
        } else {
          popupRegistry.addPopup({ type: PopupType.Transaction, hash, chainId }, hash, popupDismissalTime)
        }
      } else if (activity.type === 'signature') {
        const { chainId, original, update } = activity

        // Return early if the order is already filled
        if (original.status === UniswapXOrderStatus.FILLED) {
          return
        }

        const updatedOrder = { ...original, ...update }
        dispatch(updateSignature(updatedOrder))

        // SignatureDetails.type should not be typed as optional, but this will be fixed when we merge activity for uniswap. The default value appeases the typechecker.
        const signatureType = updatedOrder.type ?? SignatureType.SIGN_UNISWAPX_V2_ORDER

        if (updatedOrder.status === UniswapXOrderStatus.FILLED) {
          const hash = updatedOrder.txHash
          const from = original.offerer
          // Add a transaction in addition to updating signature for filled orders.
          // Order service already settled the fill — confirm immediately so ActivityPopup
          // shows "Swapped" (legacy ConfirmSwapModal did the same on FILLED without waiting
          // for a historical filler receipt that E2E/RPC may not resolve).
          dispatch(addTransaction({ chainId, from, hash, info: updatedOrder.swapInfo }))
          if (hash) {
            dispatch(
              finalizeTransaction({
                account: from,
                chainId,
                hash,
                status: TransactionStatus.Confirmed,
              }),
            )
          }
          // Replace pending Order toast with Confirmed transaction toast (same closed loop as classic).
          popupRegistry.removePopup(original.orderHash)
          popupRegistry.addPopup({ type: PopupType.Transaction, hash, chainId }, hash, popupDismissalTime)

          // Only track swap success for non-limit orders; limit order fill-time will throw off time tracking analytics
          if (original.type !== SignatureType.SIGN_LIMIT) {
            logUniswapXSwapFinalized(
              hash,
              updatedOrder.orderHash,
              chainId,
              analyticsContext,
              signatureType,
              UniswapXOrderStatus.FILLED,
            )
          }
        } else if (original.status !== updatedOrder.status) {
          const orderHash = original.orderHash
          popupRegistry.addPopup(
            { type: PopupType.Order, orderHash },
            orderHash,
            popupDismissalTime,
          )

          if (
            updatedOrder.status === UniswapXOrderStatus.CANCELLED ||
            updatedOrder.status === UniswapXOrderStatus.EXPIRED
          ) {
            logUniswapXSwapFinalized(
              undefined,
              updatedOrder.orderHash,
              chainId,
              analyticsContext,
              signatureType,
              updatedOrder.status,
            )
          }
        }
      }
    },
    [analyticsContext, dispatch],
  )
}
