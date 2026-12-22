/**
 * UniswapX gateway submit endpoints used by production web
 * (`useUniswapXSwapCallback` → getUniswapGatewayDnsUrl()).
 *
 * - GET  /nonce?address=&chainId=
 * - POST /order | /limit-order | /rfq
 *
 * Mount on `/api` before the Cloudflare generic proxy.
 */

import { Router, type Request, type Response } from 'express'
import { Routing } from '../types/tradingApi.js'
import { getLogger } from '../utils/logger.js'
import {
  getGatewayNonceForSwapper,
  storeGatewaySubmittedOrder,
} from './tradingApi/services/orderService.js'
import {
  cosignUnsignedV2DutchOrder,
  isLocalUniswapXCosignerEnabled,
} from '../services/uniswapxLocalCosigner.js'
import { scheduleLocalUniswapXV2Fill } from '../services/uniswapxLocalFiller.js'

const router = Router()

function normalizeChainId(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null
  }
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(n) || n <= 0) {
    return null
  }
  return Math.trunc(n)
}

/**
 * Map production web `orderType` (OffchainOrderType / uniswapx-service) to Routing.
 * Exact tokens only — never substring-match `limit` (would mis-route `DutchLimit`).
 */
function routingFromOrderType(orderType: unknown, isLimitPath: boolean): Routing {
  if (isLimitPath) {
    return Routing.LIMIT_ORDER
  }
  const t = typeof orderType === 'string' ? orderType.trim().toLowerCase() : ''
  if (t === 'dutch_v2' || t === 'dutchv2' || t === 'dutch-v2') {
    return Routing.DUTCH_V2
  }
  if (t === 'dutch_v3' || t === 'dutchv3' || t === 'dutch-v3') {
    return Routing.DUTCH_V3
  }
  if (t === 'priority') {
    return Routing.PRIORITY
  }
  // Web OffchainOrderType.LIMIT_ORDER = 'Limit' (not OpenAPI OrderType.DutchLimit)
  if (t === 'limit' || t === 'limit_order' || t === 'limitorder') {
    return Routing.LIMIT_ORDER
  }
  // V1 Dutch auction: production posts 'Dutch'; OpenAPI response type is DutchLimit
  if (t === 'dutch' || t === 'dutchlimit' || t === 'dutch_limit' || t === '') {
    return Routing.DUTCH_LIMIT
  }
  return Routing.DUTCH_LIMIT
}

/**
 * GET /nonce?address=&chainId=
 * Production client adds 1 to the returned nonce.
 */
router.get('/nonce', (req: Request, res: Response) => {
  try {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : ''
    const chainId = normalizeChainId(req.query.chainId)
    if (!address || chainId == null) {
      return void res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'address and chainId query params are required',
      })
    }
    const nonce = getGatewayNonceForSwapper(address, chainId)
    return void res.status(200).json({ nonce })
  } catch (error: unknown) {
    getLogger().error('uniswapxGatewaySubmit', 'GET /nonce', 'Failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return void res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

type GatewayOrderBody = {
  encodedOrder?: string
  encodedInnerOrder?: string
  orderType?: string
  signature?: string
  innerSig?: string
  chainId?: number
  tokenInChainId?: number
  quoteId?: string
  requestId?: string
}

async function handleOrderSubmit(
  req: Request,
  res: Response,
  options: { isLimit: boolean; isRfq: boolean },
): Promise<void> {
  try {
    const body = (req.body ?? {}) as GatewayOrderBody
    let encodedOrder = options.isRfq
      ? body.encodedInnerOrder || body.encodedOrder
      : body.encodedOrder
    const signature = options.isRfq ? body.innerSig || body.signature : body.signature
    const chainId = normalizeChainId(body.chainId ?? body.tokenInChainId)

    if (!encodedOrder || typeof encodedOrder !== 'string') {
      return void res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: options.isRfq ? 'encodedInnerOrder is required' : 'encodedOrder is required',
      })
    }
    if (!signature || typeof signature !== 'string') {
      return void res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: options.isRfq ? 'innerSig is required' : 'signature is required',
      })
    }
    if (chainId == null) {
      return void res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'chainId is required',
      })
    }

    const routingType = options.isRfq
      ? Routing.DUTCH_V2
      : routingFromOrderType(body.orderType, options.isLimit)

    let cosignature: string | undefined
    if (options.isRfq && isLocalUniswapXCosignerEnabled()) {
      const cosigned = await cosignUnsignedV2DutchOrder(encodedOrder, chainId)
      encodedOrder = cosigned.encodedCosignedOrder
      cosignature = cosigned.cosignature
    }

    const { orderHash } = storeGatewaySubmittedOrder({
      encodedOrder,
      signature,
      chainId,
      routingType,
      quoteId: typeof body.quoteId === 'string' ? body.quoteId : undefined,
      requestId: typeof body.requestId === 'string' ? body.requestId : undefined,
      cosignature,
    })

    if (options.isRfq) {
      scheduleLocalUniswapXV2Fill(orderHash)
      return void res.status(201).json({ orderHash })
    }
    return void res.status(201).json({ hash: orderHash })
  } catch (error: unknown) {
    getLogger().error('uniswapxGatewaySubmit', 'handleOrderSubmit', 'Failed', {
      error: error instanceof Error ? error.message : String(error),
      isLimit: options.isLimit,
      isRfq: options.isRfq,
    })
    return void res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}

router.post('/order', (req: Request, res: Response) => {
  void handleOrderSubmit(req, res, { isLimit: false, isRfq: false })
})

router.post('/limit-order', (req: Request, res: Response) => {
  void handleOrderSubmit(req, res, { isLimit: true, isRfq: false })
})

router.post('/rfq', (req: Request, res: Response) => {
  void handleOrderSubmit(req, res, { isLimit: false, isRfq: true })
})

export default router
