/**
 * markOrderFilled → GET /orders returns filled + txHash + settledAmounts.
 */

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { Routing } from '../../../types/tradingApi.js'
import { TradingApiOrderStatus } from '../../../types/tradingApi.js'
import {
  clearOrderStorage,
  getOrdersService,
  markOrderFilled,
  storeGatewaySubmittedOrder,
} from './orderService.js'
import { generateEncodedOrder } from '../../../services/quoteService.orderUtils.js'
import { DutchOrder } from '@laotl5342/uniswapx-sdk'

const SWAPPER = '0x24791Cac57BF48328D9FE103Ce402Cfe4c0D8b07'
const DEADLINE = Math.floor(Date.now() / 1000) + 3600
const CHAIN_ID = 1

function buildEncodedDutchOrder(): { encodedOrder: string; orderHash: string } {
  const orderInfo = {
    chainId: CHAIN_ID,
    permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    reactor: '0x6000da47483062A0D734Ba3dc7576Ce6A0B645C4',
    swapper: SWAPPER,
    nonce: '42',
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

describe('markOrderFilled', () => {
  const prevStorage = process.env.ORDER_ENABLE_STORAGE

  beforeEach(() => {
    clearOrderStorage()
    process.env.ORDER_ENABLE_STORAGE = 'true'
  })

  afterEach(() => {
    if (prevStorage === undefined) {
      delete process.env.ORDER_ENABLE_STORAGE
    } else {
      process.env.ORDER_ENABLE_STORAGE = prevStorage
    }
    clearOrderStorage()
  })

  it('should return false when orderId is unknown', () => {
    expect(markOrderFilled('0xdead', { txHash: '0xabc' })).toBe(false)
  })

  it('should return false when txHash is empty', () => {
    const { encodedOrder, orderHash } = buildEncodedDutchOrder()
    storeGatewaySubmittedOrder({
      encodedOrder,
      signature: `0x${'11'.repeat(65)}`,
      chainId: CHAIN_ID,
      routingType: Routing.DUTCH_LIMIT,
    })
    expect(markOrderFilled(orderHash, { txHash: '  ' })).toBe(false)
  })

  it('should mark order filled and expose txHash/settledAmounts via getOrdersService', () => {
    const { encodedOrder, orderHash } = buildEncodedDutchOrder()
    storeGatewaySubmittedOrder({
      encodedOrder,
      signature: `0x${'11'.repeat(65)}`,
      chainId: CHAIN_ID,
      routingType: Routing.DUTCH_LIMIT,
    })

    const settledAmounts = [
      {
        tokenIn: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
        amountIn: '1000000000000000000',
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        amountOut: '950000',
      },
    ]
    const txHash = '0x0535a06becd0df1f578bd31a79371c5c31de7c1466de6ddf11c2f447a841b6ef'
    expect(
      markOrderFilled(orderHash, {
        txHash,
        filler: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
        settledAmounts,
      }),
    ).toBe(true)

    const res = getOrdersService({ orderId: orderHash })
    expect(res.orders).toHaveLength(1)
    expect(res.orders[0].orderStatus).toBe(TradingApiOrderStatus.FILLED)
    expect(res.orders[0].txHash).toBe(txHash)
    expect(res.orders[0].settledAmounts).toEqual(settledAmounts)
  })
})
