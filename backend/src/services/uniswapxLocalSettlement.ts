/**
 * Close the local UniswapX DUTCH_V2 loop after Trading API `POST /v1/order`
 * (production web saga → `submitOrder`), mirroring gateway `POST /rfq` cosign+fill.
 */

import { getLogger } from '../utils/logger.js'
import {
  attachLocalCosignedV2Order,
  getStoredOrder,
} from '../routes/tradingApi/services/orderService.js'
import { Routing } from '../types/tradingApi.js'
import {
  cosignUnsignedV2DutchOrder,
  isLocalUniswapXCosignerEnabled,
} from './uniswapxLocalCosigner.js'
import {
  isLocalUniswapXFillEnabled,
  scheduleLocalUniswapXV2Fill,
} from './uniswapxLocalFiller.js'

/**
 * Cosign a stored unsigned DUTCH_V2 order and schedule Anvil reactor.execute when enabled.
 * No-op when local cosigner is off or the order is missing / not DUTCH_V2.
 */
export async function settleLocalDutchV2AfterTradingApiOrder(orderId: string): Promise<void> {
  if (!orderId || !isLocalUniswapXCosignerEnabled()) {
    return
  }

  const stored = getStoredOrder(orderId)
  if (!stored) {
    getLogger().warn(
      'uniswapxLocalSettlement',
      'settleLocalDutchV2AfterTradingApiOrder',
      'Stored order not found; skip local settlement',
      { orderId },
    )
    return
  }

  if (stored.routingType !== Routing.DUTCH_V2) {
    return
  }

  const quote = stored.orderRequest.quote
  if (!quote || typeof quote !== 'object' || !('encodedOrder' in quote)) {
    return
  }
  const encodedOrder =
    typeof (quote as { encodedOrder?: unknown }).encodedOrder === 'string'
      ? (quote as { encodedOrder: string }).encodedOrder
      : ''
  if (!encodedOrder || encodedOrder.length < 10) {
    return
  }

  const chainId =
    'orderInfo' in quote && quote.orderInfo && typeof quote.orderInfo === 'object'
      ? Number((quote.orderInfo as { chainId?: number }).chainId ?? 1)
      : 1
  if (!Number.isFinite(chainId) || chainId <= 0) {
    return
  }

  try {
    const cosigned = await cosignUnsignedV2DutchOrder(encodedOrder, chainId)
    attachLocalCosignedV2Order(orderId, {
      encodedCosignedOrder: cosigned.encodedCosignedOrder,
      cosignature: cosigned.cosignature,
      orderHash: cosigned.orderHash,
    })
    if (isLocalUniswapXFillEnabled()) {
      scheduleLocalUniswapXV2Fill(orderId)
    }
  } catch (error: unknown) {
    getLogger().error(
      'uniswapxLocalSettlement',
      'settleLocalDutchV2AfterTradingApiOrder',
      'Local DUTCH_V2 cosign/fill failed',
      {
        orderId,
        error: error instanceof Error ? error.message : String(error),
      },
    )
    // Order is already accepted by Trading API; do not fail the HTTP response.
  }
}
