/**
 * UniswapX status gateway (production shape used by apps/web activity polling).
 *
 * Web polls: `${getUniswapGatewayDnsUrl()}/orders?swapper=&orderHashes=`
 * (and `limit-orders` for SIGN_LIMIT). See apps/web/src/state/activity/polling/orders.ts.
 *
 * Must be mounted on `/api` **before** the generic Cloudflare gateway proxy so local
 * E2E / offline stacks do not forward empty upstream responses.
 *
 * Storage keys come from Trading API `createOrderService` (quote.orderId / orderHash).
 *
 * Trading API OpenAPI `OrderType` has no `Limit`; Limit is a uniswapx-service / web
 * OffchainOrderType. We rewrite type → `Limit` when stored routing is LIMIT_ORDER.
 */

import { Router, type Request, type Response } from 'express'
import type { UniswapXOrder } from '../types/tradingApi.js'
import { Routing } from '../types/tradingApi.js'
import { getLogger } from '../utils/logger.js'
import { getOrdersService, getStoredOrder } from './tradingApi/services/orderService.js'

/** Web `OffchainOrderType.LIMIT_ORDER` / uniswapx-service Limit entity type string. */
const GATEWAY_LIMIT_ORDER_TYPE = 'Limit'

const router = Router()

function normalizeQueryCsv(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined
  }
  if (Array.isArray(value)) {
    const joined = value
      .map((s) => String(s).trim())
      .filter(Boolean)
      .join(',')
    return joined || undefined
  }
  const s = String(value).trim()
  return s || undefined
}

/**
 * Trading API UniswapXOrder uses `orderId`; uniswapx-service / web pollers use `orderHash`.
 *
 * Gateway status `type` follows uniswapx-service / web OffchainOrderType — not OpenAPI
 * OrderType alone:
 * - LIMIT_ORDER → `Limit`
 * - DUTCH_LIMIT (V1 auction) → `Dutch` (OpenAPI stores DutchLimit on Trading API responses)
 */
function toGatewayStatusOrder(order: UniswapXOrder): Record<string, unknown> {
  const stored = getStoredOrder(order.orderId)
  const routing = stored?.routingType
  let gatewayType: string | undefined
  if (routing === Routing.LIMIT_ORDER) {
    gatewayType = GATEWAY_LIMIT_ORDER_TYPE
  } else if (routing === Routing.DUTCH_LIMIT) {
    gatewayType = 'Dutch'
  }
  return {
    ...order,
    orderHash: order.orderId,
    ...(gatewayType ? { type: gatewayType } : {}),
    // Web FilledUniswapXBackendOrder optional filler (not on OpenAPI UniswapXOrder).
    ...(stored?.filler ? { filler: stored.filler } : {}),
  }
}

function isLimitOrderType(type: unknown): boolean {
  if (typeof type !== 'string') {
    return false
  }
  const t = type.toLowerCase()
  return t === 'limit' || t === 'limit_order'
}

function handleGetOrders(req: Request, res: Response, options: { limitOrdersOnly: boolean }): void {
  try {
    const orderHashes = normalizeQueryCsv(req.query.orderHashes)
    const swapper = normalizeQueryCsv(req.query.swapper)

    if (!orderHashes && !swapper) {
      return void res.status(200).json({ orders: [] })
    }

    // Do not filter by OpenAPI OrderType for Limit — OpenAPI has no Limit; filter after rewrite.
    const response = getOrdersService({
      orderIds: orderHashes,
      swapper: orderHashes ? undefined : swapper,
    })

    let orders = response.orders.map(toGatewayStatusOrder)

    // When looking up by hash, optionally enforce swapper match (production filters by both).
    if (orderHashes && swapper) {
      const swapperLower = swapper.toLowerCase()
      orders = orders.filter((order) => {
        const s = typeof order.swapper === 'string' ? order.swapper.toLowerCase() : ''
        return !s || s === swapperLower
      })
    }

    // `/orders` keeps Dutch V1 (`Dutch`) and excludes Limit-only entities.
    // `/limit-orders` keeps only Limit (SIGN_LIMIT / OffchainOrderType.Limit).
    if (options.limitOrdersOnly) {
      orders = orders.filter((order) => isLimitOrderType(order.type))
    } else {
      orders = orders.filter((order) => !isLimitOrderType(order.type))
    }

    return void res.status(200).json({ orders })
  } catch (error: unknown) {
    getLogger().error('uniswapxGatewayOrders', 'handleGetOrders', 'Failed to list gateway orders', {
      error: error instanceof Error ? error.message : String(error),
      limitOrdersOnly: options.limitOrdersOnly,
    })
    return void res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}

/**
 * GET /orders?swapper=&orderHashes=
 * Mounted at `/api` → `/api/orders`
 */
router.get('/orders', (req: Request, res: Response) => {
  handleGetOrders(req, res, { limitOrdersOnly: false })
})

/**
 * GET /limit-orders?swapper=&orderHashes=
 * Mounted at `/api` → `/api/limit-orders`
 */
router.get('/limit-orders', (req: Request, res: Response) => {
  handleGetOrders(req, res, { limitOrdersOnly: true })
})

export default router
