import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { DEFAULT_TXN_DISMISS_MS, L2_TXN_DISMISS_MS } from 'constants/misc'
import {
  ActivityUpdate,
  BatchTransactionUpdate,
  isBatchTransactionUpdate,
} from 'state/activity/types'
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
import type { AppStore } from 'state/storeFactory'
import type { ITraceContext } from 'utilities/src/telemetry/trace/TraceContext'

type ApplyActivityUpdateDeps = {
  dispatch: AppStore['dispatch']
  analyticsContext: ITraceContext
}

/**
 * Applies the chain tx hash to the batch record when a batched transaction is confirmed (WEB-7631).
 * Migrates Redux key from batchId → on-chain hash and dismisses the placeholder popup.
 */
export function applyBatchTransactionHash(
  activity: BatchTransactionUpdate,
  updateHash: string,
  dispatch: AppStore['dispatch'],
): void {
  const batchPlaceholderKey = activity.original.hash

  dispatch(
    applyTransactionHashToBatch({
      account: activity.original.from,
      batchId: activity.original.batchInfo.batchId,
      chainId: activity.original.batchInfo.chainId,
      hash: updateHash,
    }),
  )

  if (batchPlaceholderKey !== updateHash) {
    popupRegistry.removePopup(batchPlaceholderKey)
  }
}

export function applyActivityUpdate(
  activity: ActivityUpdate,
  { dispatch, analyticsContext }: ApplyActivityUpdateDeps,
): void {
  const popupDismissalTime = isL2ChainId(activity.chainId)
    ? L2_TXN_DISMISS_MS
    : DEFAULT_TXN_DISMISS_MS

  if (activity.type === 'transaction') {
    const { original, update } = activity
    const chainId = isBatchTransactionUpdate(activity)
      ? activity.original.batchInfo.chainId
      : activity.chainId

    if (isBatchTransactionUpdate(activity) && update.hash) {
      applyBatchTransactionHash(activity, update.hash, dispatch)
    }

    const hash = update.hash ?? original.hash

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

    // Dismiss pending/placeholder toast so Confirmed toast can mount (same key would otherwise no-op
    // before registry replace; classic + batch share this refresh contract).
    popupRegistry.removePopup(original.hash)
    if (hash !== original.hash) {
      popupRegistry.removePopup(hash)
    }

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

    if (original.status === UniswapXOrderStatus.FILLED) {
      return
    }

    const updatedOrder = { ...original, ...update }
    dispatch(updateSignature(updatedOrder))

    const signatureType = updatedOrder.type ?? SignatureType.SIGN_UNISWAPX_V2_ORDER

    if (updatedOrder.status === UniswapXOrderStatus.FILLED) {
      const hash = updatedOrder.txHash
      const from = original.offerer
      // Order service already settled — confirm immediately for "Swapped" ActivityPopup
      // (parity with legacy ConfirmSwapModal FILLED → success; avoid waiting on filler receipt).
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
      popupRegistry.addPopup({ type: PopupType.Order, orderHash }, orderHash, popupDismissalTime)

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
}
