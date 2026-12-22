/**
 * UniswapX gateway submit: GET /api/nonce + POST /api/order → GET /api/orders closed loop.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'
import { DutchOrder } from '@laotl5342/uniswapx-sdk'
import { BigNumber } from '@ethersproject/bignumber'

import uniswapxGatewayOrders from './uniswapxGatewayOrders.js'
import uniswapxGatewaySubmit from './uniswapxGatewaySubmit.js'
import { clearOrderStorage } from './tradingApi/services/orderService.js'
import { generateEncodedOrder } from '../services/quoteService.orderUtils.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api', uniswapxGatewayOrders)
  app.use('/api', uniswapxGatewaySubmit)
  return app
}

const SWAPPER = '0x24791Cac57BF48328D9FE103Ce402Cfe4c0D8b07'
const DEADLINE = Math.floor(Date.now() / 1000) + 3600
const CHAIN_ID = 1

function buildEncodedDutchOrder(): { encodedOrder: string; orderHash: string } {
  const orderInfo = {
    chainId: CHAIN_ID,
    permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    reactor: '0x6000da47483062A0D734Ba3dc7576Ce6A0B645C4',
    swapper: SWAPPER,
    nonce: '1',
    deadline: DEADLINE,
    additionalValidationContract: '0x0000000000000000000000000000000000000000',
    additionalValidationData: '0x',
    decayStartTime: DEADLINE - 60,
    decayEndTime: DEADLINE,
    exclusiveFiller: '0x0000000000000000000000000000000000000000',
    exclusivityOverrideBps: '0',
    input: {
      token: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      startAmount: '1000000000000000000',
      endAmount: '1000000000000000000',
    },
    outputs: [
      {
        token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        startAmount: '1000000',
        endAmount: '900000',
        recipient: SWAPPER,
      },
    ],
  }
  const encodedOrder = generateEncodedOrder(orderInfo)
  const orderHash = DutchOrder.parse(encodedOrder, CHAIN_ID).hash()
  return { encodedOrder, orderHash }
}

describe('UniswapX gateway submit + status closed loop', () => {
  let app: Express
  const prevStorage = process.env.ORDER_ENABLE_STORAGE
  const prevCosigner = process.env.UNISWAPX_LOCAL_COSIGNER

  beforeEach(() => {
    clearOrderStorage()
    app = createTestApp()
    process.env.ORDER_ENABLE_STORAGE = 'true'
    delete process.env.UNISWAPX_LOCAL_COSIGNER
  })

  afterEach(() => {
    if (prevStorage === undefined) {
      delete process.env.ORDER_ENABLE_STORAGE
    } else {
      process.env.ORDER_ENABLE_STORAGE = prevStorage
    }
    if (prevCosigner === undefined) {
      delete process.env.UNISWAPX_LOCAL_COSIGNER
    } else {
      process.env.UNISWAPX_LOCAL_COSIGNER = prevCosigner
    }
    clearOrderStorage()
  })

  it('should return 400 when GET /nonce missing address', async () => {
    const res = await request(app).get('/api/nonce').query({ chainId: 1 }).expect(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('should return nonce 0 when no orders stored for swapper', async () => {
    const res = await request(app)
      .get('/api/nonce')
      .query({ address: SWAPPER, chainId: CHAIN_ID })
      .expect(200)
    expect(res.body.nonce).toBe('0')
  })

  it('should reject POST /order without encodedOrder', async () => {
    const res = await request(app).post('/api/order').send({ signature: '0xab', chainId: 1 }).expect(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('should store POST /order and return hash; GET /orders finds orderHash', async () => {
    const { encodedOrder, orderHash } = buildEncodedDutchOrder()
    const submit = await request(app)
      .post('/api/order')
      .send({
        encodedOrder,
        signature: `0x${'11'.repeat(65)}`,
        chainId: CHAIN_ID,
        orderType: 'Dutch',
        quoteId: 'q1',
        requestId: 'r1',
      })
      .expect(201)

    expect(submit.body.hash).toBe(orderHash)
    expect(submit.body.orderId).toBeUndefined()

    const status = await request(app)
      .get('/api/orders')
      .query({ swapper: SWAPPER, orderHashes: orderHash })
      .expect(200)

    expect(status.body.orders).toHaveLength(1)
    expect(status.body.orders[0].orderHash).toBe(orderHash)
    // Gateway V1 status type is production OffchainOrderType.Dutch — not OpenAPI DutchLimit
    expect(status.body.orders[0].type).toBe('Dutch')
    expect(status.body.orders[0].type).not.toBe('Limit')

    const nonceRes = await request(app)
      .get('/api/nonce')
      .query({ address: SWAPPER, chainId: CHAIN_ID })
      .expect(200)
    expect(BigNumber.from(nonceRes.body.nonce).toNumber()).toBeGreaterThanOrEqual(1)
  })

  it('should not treat DutchLimit orderType as Limit routing', async () => {
    const { encodedOrder, orderHash } = buildEncodedDutchOrder()
    await request(app)
      .post('/api/order')
      .send({
        encodedOrder,
        signature: `0x${'22'.repeat(65)}`,
        chainId: CHAIN_ID,
        orderType: 'DutchLimit',
      })
      .expect(201)

    const status = await request(app)
      .get('/api/orders')
      .query({ orderHashes: orderHash })
      .expect(200)
    expect(status.body.orders).toHaveLength(1)
    expect(status.body.orders[0].type).toBe('Dutch')

    const limitOnly = await request(app)
      .get('/api/limit-orders')
      .query({ orderHashes: orderHash })
      .expect(200)
    expect(limitOnly.body.orders).toHaveLength(0)
  })

  it('should cosign DUTCH_V2 RFQ when local cosigner is enabled and return real orderHash', async () => {
    process.env.UNISWAPX_LOCAL_COSIGNER = '1'
    const { BigNumber } = await import('@ethersproject/bignumber')
    const { UnsignedV2DutchOrder } = await import('@laotl5342/uniswapx-sdk')
    const { getLocalUniswapXCosignerAddress } = await import('../services/uniswapxLocalCosigner.js')
    const cosigner = getLocalUniswapXCosignerAddress()!
    const ZERO = '0x0000000000000000000000000000000000000000'
    const unsigned = new UnsignedV2DutchOrder(
      {
        reactor: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
        swapper: SWAPPER,
        nonce: BigNumber.from(99),
        deadline: DEADLINE,
        additionalValidationContract: ZERO,
        additionalValidationData: '0x',
        cosigner,
        input: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          startAmount: BigNumber.from(300_000_000),
          endAmount: BigNumber.from(300_000_000),
        },
        outputs: [
          {
            token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
            startAmount: BigNumber.from('1000000000000000000'),
            endAmount: BigNumber.from('900000000000000000'),
            recipient: SWAPPER,
          },
        ],
      },
      CHAIN_ID,
    )

    const submit = await request(app)
      .post('/api/rfq')
      .send({
        encodedInnerOrder: unsigned.serialize(),
        innerSig: `0x${'33'.repeat(65)}`,
        tokenInChainId: CHAIN_ID,
        tokenOutChainId: CHAIN_ID,
        quoteId: 'q-rfq',
        requestId: 'r-rfq',
      })
      .expect(201)

    expect(submit.body.orderHash).toMatch(/^0x[a-fA-F0-9]{64}$/)

    const status = await request(app)
      .get('/api/orders')
      .query({ orderHashes: submit.body.orderHash })
      .expect(200)
    expect(status.body.orders).toHaveLength(1)
    expect(status.body.orders[0].orderHash).toBe(submit.body.orderHash)
    expect(status.body.orders[0].orderStatus).toBe('open')
    expect(status.body.orders[0].cosignature).toMatch(/^0x/)
  })
})
