/**
 * UniswapX gateway status: GET /api/orders?orderHashes= — web activity polling shape.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import uniswapxGatewayOrders from './uniswapxGatewayOrders.js'
import {
  clearOrderStorage,
  createOrderService,
} from './tradingApi/services/orderService.js'
import { Routing } from '../types/tradingApi.js'
import type { OrderRequest } from '../types/tradingApi.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api', uniswapxGatewayOrders)
  return app
}

const ORDER_HASH = '0x8052e324db06c4bd3e8cb284c362f268f586d3b964808857c21678c7b7349794'
const SWAPPER = '0x24791Cac57BF48328D9FE103Ce402Cfe4c0D8b07'
const DEADLINE = Math.floor(Date.now() / 1000) + 3600

function dutchV2OrderRequest(): OrderRequest {
  return {
    signature:
      '0xa6899c1eb06c20588b32583c153ac6c6e0b4d3a9ebc0e3c67142a97416be5de74ba2971d0dbc9941ed98d22b6a2ebab81186e3652942c909a43bb6d1d3d6e5461b',
    routing: Routing.DUTCH_V2,
    quote: {
      orderId: ORDER_HASH,
      orderHash: ORDER_HASH,
      quoteId: 'quote-gateway-1',
      encodedOrder: '0x1234',
      orderInfo: {
        chainId: 1,
        reactor: '0x0000000000000000000000000000000000000001',
        swapper: SWAPPER,
        nonce: '1',
        deadline: DEADLINE,
        additionalValidationContract: '0x0000000000000000000000000000000000000000',
        additionalValidationData: '0x',
        input: {
          token: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
          startAmount: '300000',
          endAmount: '300000',
        },
        outputs: [
          {
            token: '0x0000000000000000000000000000000000000000',
            startAmount: '1000',
            endAmount: '900',
            recipient: SWAPPER,
          },
        ],
        cosigner: '0x0000000000000000000000000000000000000003',
      },
    },
  } as OrderRequest
}

describe('GET /api/orders (UniswapX gateway status)', () => {
  let app: Express
  const prevSig = process.env.ORDER_ENABLE_SIGNATURE_VALIDATION
  const prevStorage = process.env.ORDER_ENABLE_STORAGE

  beforeEach(() => {
    clearOrderStorage()
    app = createTestApp()
    process.env.ORDER_ENABLE_SIGNATURE_VALIDATION = 'false'
    process.env.ORDER_ENABLE_STORAGE = 'true'
  })

  afterEach(() => {
    if (prevSig === undefined) {
      delete process.env.ORDER_ENABLE_SIGNATURE_VALIDATION
    } else {
      process.env.ORDER_ENABLE_SIGNATURE_VALIDATION = prevSig
    }
    if (prevStorage === undefined) {
      delete process.env.ORDER_ENABLE_STORAGE
    } else {
      process.env.ORDER_ENABLE_STORAGE = prevStorage
    }
    clearOrderStorage()
  })

  it('should return empty orders when orderHashes and swapper are missing', async () => {
    const res = await request(app).get('/api/orders').expect(200)
    expect(res.body).toEqual({ orders: [] })
  })

  it('should return orderHash matching stored quote.orderId after createOrderService', async () => {
    const created = await createOrderService(dutchV2OrderRequest())
    expect(created.orderId).toBe(ORDER_HASH)

    const res = await request(app)
      .get('/api/orders')
      .query({ swapper: SWAPPER, orderHashes: ORDER_HASH })
      .expect(200)

    expect(res.body.orders).toHaveLength(1)
    expect(res.body.orders[0].orderHash).toBe(ORDER_HASH)
    expect(res.body.orders[0].orderId).toBe(ORDER_HASH)
    expect(res.body.orders[0].orderStatus).toBe('open')
  })
})
