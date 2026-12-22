import { SwapEventName } from 'uniswap/src/features/telemetry/events'
import { SignatureType } from 'state/signatures/types'
import { ConfirmedTransactionDetails, WebTransactionType } from 'state/transactions/types'
import { UniswapXOrderStatus } from 'types/uniswapx'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { SwapRouting } from 'uniswap/src/features/telemetry/types'
import {
  SwapEventType,
  timestampTracker,
} from 'uniswap/src/features/transactions/swap/utils/SwapEventTimestampTracker'
import { TransactionOriginType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { recordE2eIssue } from 'tracing/e2eTraceCollector'
import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import {
  SWAP_E2E_PIPELINE_ISSUE_CODES,
  buildSwapAmplitudeE2eContext,
  buildSwapOnchainFailedE2eContext,
  buildUniswapXOrderNotFilledE2eContext,
} from 'utilities/src/e2e/swapForensics'
import { getLogger } from 'utilities/src/logger/logger'
import { ITraceContext } from 'utilities/src/telemetry/trace/TraceContext'

type OnChainSwapTransactionType = WebTransactionType.SWAP | WebTransactionType.BRIDGE
const TRANSACTION_TYPE_TO_SWAP_ROUTING: Record<OnChainSwapTransactionType, SwapRouting> = {
  [WebTransactionType.SWAP]: 'classic',
  [WebTransactionType.BRIDGE]: 'bridge',
}

export function logSwapFinalized(
  hash: string,
  batchId: string | undefined,
  chainInId: number,
  chainOutId: number,
  analyticsContext: ITraceContext,
  status: ConfirmedTransactionDetails['status'],
  type: OnChainSwapTransactionType,
) {
  const hasSetSwapSuccess = timestampTracker.hasTimestamp(SwapEventType.FirstSwapSuccess)
  const elapsedTime = timestampTracker.setElapsedTime(SwapEventType.FirstSwapSuccess)

  const event =
    status === TransactionStatus.Confirmed
      ? SwapEventName.SWAP_TRANSACTION_COMPLETED
      : SwapEventName.SWAP_TRANSACTION_FAILED

  sendAnalyticsEvent(event, {
    routing: TRANSACTION_TYPE_TO_SWAP_ROUTING[type],
    // We only log the time-to-swap metric for the first swap of a session,
    // so if it was previously set we log undefined here.
    time_to_swap: hasSetSwapSuccess ? undefined : elapsedTime,
    time_to_swap_since_first_input: hasSetSwapSuccess
      ? undefined
      : timestampTracker.getElapsedTime(
          SwapEventType.FirstSwapSuccess,
          SwapEventType.FirstSwapAction,
        ),
    hash,
    batch_id: batchId,
    chain_id: chainInId,
    chain_id_in: chainInId,
    chain_id_out: chainOutId,
    transactionOriginType: TransactionOriginType.Internal,
    ...analyticsContext,
  })

  // E2E diary marker only (collector no-ops outside Playwright) — correlates Amplitude TTS with toast.
  if (status === TransactionStatus.Confirmed) {
    recordE2eIssue({
      severity: 'warn',
      code: SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_EMITTED,
      message: 'SWAP_TRANSACTION_COMPLETED analytics emitted',
      context: buildSwapAmplitudeE2eContext({
        eventType: SwapEventName.SWAP_TRANSACTION_COMPLETED,
        hash,
        batchId,
        chainId: chainInId,
        routing: TRANSACTION_TYPE_TO_SWAP_ROUTING[type],
        timeToSwap: hasSetSwapSuccess ? undefined : elapsedTime,
        timeToSwapSinceFirstInput: hasSetSwapSuccess
          ? undefined
          : timestampTracker.getElapsedTime(
              SwapEventType.FirstSwapSuccess,
              SwapEventType.FirstSwapAction,
            ),
      }),
    })
    // Same closed-loop signal E2E latches when Confirmed ActivityPopup already auto-dismissed.
    recordSwapE2eDiagnostic(
      'swapFlowLoggers.logSwapFinalized',
      buildSwapAmplitudeE2eContext({
        eventType: SwapEventName.SWAP_TRANSACTION_COMPLETED,
        hash,
        batchId,
        chainId: chainInId,
        routing: TRANSACTION_TYPE_TO_SWAP_ROUTING[type],
        timeToSwap: hasSetSwapSuccess ? undefined : elapsedTime,
        timeToSwapSinceFirstInput: hasSetSwapSuccess
          ? undefined
          : timestampTracker.getElapsedTime(
              SwapEventType.FirstSwapSuccess,
              SwapEventType.FirstSwapAction,
            ),
      }),
    )
  }

  // log failed swaps to datadog
  if (status === TransactionStatus.Failed && type === WebTransactionType.SWAP) {
    getLogger().warn('swapFlowLoggers', 'logSwapFinalized', 'Onchain Swap Failure', {
      hash,
      chainId: chainInId,
    })
    recordE2eIssue({
      severity: 'error',
      code: 'SWAP_ONCHAIN_FAILED',
      message: 'Onchain swap transaction failed',
      context: buildSwapOnchainFailedE2eContext({
        hash,
        chainId: chainInId,
        batchId,
        routing: TRANSACTION_TYPE_TO_SWAP_ROUTING[type],
      }),
    })
    recordSwapE2eDiagnostic(
      'swapFlowLoggers.logSwapFinalized',
      buildSwapOnchainFailedE2eContext({
        hash,
        chainId: chainInId,
        batchId,
        routing: TRANSACTION_TYPE_TO_SWAP_ROUTING[type],
      }),
    )
  }
}

const SIGNATURE_TYPE_TO_SWAP_ROUTING: Record<SignatureType, SwapRouting> = {
  [SignatureType.SIGN_LIMIT]: 'limit_order',
  [SignatureType.SIGN_PRIORITY_ORDER]: 'priority_order',
  [SignatureType.SIGN_UNISWAPX_V2_ORDER]: 'uniswap_x_v2',
  [SignatureType.SIGN_UNISWAPX_V3_ORDER]: 'uniswap_x_v3',
  [SignatureType.SIGN_UNISWAPX_ORDER]: 'uniswap_x',
}

export function logUniswapXSwapFinalized(
  hash: string | undefined,
  orderHash: string,
  chainId: number,
  analyticsContext: ITraceContext,
  signatureType: SignatureType,
  status: UniswapXOrderStatus.FILLED | UniswapXOrderStatus.CANCELLED | UniswapXOrderStatus.EXPIRED,
) {
  const hasSetSwapSuccess = timestampTracker.hasTimestamp(SwapEventType.FirstSwapSuccess)
  const elapsedTime = timestampTracker.setElapsedTime(SwapEventType.FirstSwapSuccess)

  const event =
    status === UniswapXOrderStatus.FILLED
      ? SwapEventName.SWAP_TRANSACTION_COMPLETED
      : SwapEventName.SWAP_TRANSACTION_FAILED

  sendAnalyticsEvent(event, {
    routing: SIGNATURE_TYPE_TO_SWAP_ROUTING[signatureType],
    order_hash: orderHash,
    transactionOriginType: TransactionOriginType.Internal,
    // We only log the time-to-swap metric for the first swap of a session,
    // so if it was previously set we log undefined here.
    time_to_swap: hasSetSwapSuccess ? undefined : elapsedTime,
    time_to_swap_since_first_input: hasSetSwapSuccess
      ? undefined
      : timestampTracker.getElapsedTime(
          SwapEventType.FirstSwapSuccess,
          SwapEventType.FirstSwapAction,
        ),
    hash,
    chain_id: chainId,
    ...analyticsContext,
  })

  if (status === UniswapXOrderStatus.FILLED) {
    recordE2eIssue({
      severity: 'warn',
      code: SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_EMITTED,
      message: 'SWAP_TRANSACTION_COMPLETED analytics emitted (UniswapX)',
      context: buildSwapAmplitudeE2eContext({
        eventType: SwapEventName.SWAP_TRANSACTION_COMPLETED,
        hash,
        chainId,
        routing: SIGNATURE_TYPE_TO_SWAP_ROUTING[signatureType],
        timeToSwap: hasSetSwapSuccess ? undefined : elapsedTime,
        timeToSwapSinceFirstInput: hasSetSwapSuccess
          ? undefined
          : timestampTracker.getElapsedTime(
              SwapEventType.FirstSwapSuccess,
              SwapEventType.FirstSwapAction,
            ),
      }),
    })
  }

  if (status !== UniswapXOrderStatus.FILLED) {
    recordE2eIssue({
      severity: 'error',
      code: 'UNISWAPX_ORDER_NOT_FILLED',
      message: `UniswapX order ended with status ${status}`,
      context: buildUniswapXOrderNotFilledE2eContext({
        orderHash,
        hash,
        chainId,
        signatureType: String(signatureType),
        status: String(status),
      }),
    })
  }
}
