import { OffchainOrderType } from 'state/routing/types'

export enum UniswapXOrderStatus {
  FILLED = 'filled',
  OPEN = 'open',
  EXPIRED = 'expired',
  ERROR = 'error',
  CANCELLED = 'cancelled',
  PENDING_CANCELLATION = 'pending-cancellation',
  INSUFFICIENT_FUNDS = 'insufficient-funds',
}

/**
 * Backend (API) order shape: response from UniswapX status API (orders?orderHashes=...).
 * Mirrors UniswapXOrderEntity at https://github.com/Uniswap/uniswapx-service/blob/main/lib/entities/Order.ts
 *
 * Relationship with frontend UniswapXOrderDetails (state/signatures/types):
 * - Same logical order (matched by orderHash); backend has full entity (encodedOrder, input/outputs, etc.).
 * - Frontend state is built from the signing flow (trade → orderHash, swapInfo) and only receives
 *   orderStatus, txHash, settledAmounts from polling; we do not store the full backend shape.
 * - updateOrders() in state/activity/polling/orders.ts maps backend → frontend update (status, txHash, settledAmounts).
 */
interface BaseUniswapXBackendOrder {
  type: OffchainOrderType
  encodedOrder: string
  signature: string
  nonce: string
  orderHash: string
  orderStatus: UniswapXOrderStatus
  chainId: number
  swapper: string
  reactor: string
  decayStartTime: number
  decayEndTime: number
  deadline: number
  input: {
    token: string
    startAmount?: string
    endAmount?: string
  }
  outputs: [
    {
      recipient: string
      startAmount: string
      endAmount: string
      token: string
    },
  ]
  createdAt?: number
  // QuoteId field is defined when the order has a quote associated with it.
  quoteId?: string
  cosignerData?: {
    decayStartTime: number
    decayEndTime: number
    exclusiveFiller: string
    inputOverride: string
    outputOverrides: string[]
  }
  cosignature?: string
}

interface NonfilledUniswapXBackendOrder extends BaseUniswapXBackendOrder {
  orderStatus:
    | UniswapXOrderStatus.OPEN
    | UniswapXOrderStatus.EXPIRED
    | UniswapXOrderStatus.ERROR
    | UniswapXOrderStatus.CANCELLED
    | UniswapXOrderStatus.INSUFFICIENT_FUNDS
}

interface FilledUniswapXBackendOrder extends BaseUniswapXBackendOrder {
  orderStatus: UniswapXOrderStatus.FILLED
  // Filler field is defined when the order has been filled and the status tracking function has recorded the filler address.
  filler?: string
  // TxHash field is defined when the order has been filled and there is a txHash associated with the fill.
  txHash: string
  // SettledAmount field is defined for v1 orders when the order has been filled and the fill amounts have been recorded.
  settledAmounts?: [
    {
      tokenIn: string
      amountIn: string
      tokenOut: string
      amountOut: string
    },
  ]
}

export type UniswapXBackendOrder = FilledUniswapXBackendOrder | NonfilledUniswapXBackendOrder

export type OrderQueryResponse = {
  orders: UniswapXBackendOrder[]
}
