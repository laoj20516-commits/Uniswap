/**
 * POST /v1/interface-data-api/forward — disabled under Jest (readInterfaceDataApiForwardEnv).
 */
import express from 'express'
import axios from 'axios'
import request from 'supertest'
import { describe, expect, it } from '@jest/globals'
import { jsonBodyParseErrorHandler } from '../middleware/jsonBodyParseErrorHandler.js'
import interfaceDataApiForward from './interfaceDataApiForward.js'

function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/interface-data-api', interfaceDataApiForward)
  app.use(jsonBodyParseErrorHandler)
  return app
}

describe('POST /v1/interface-data-api/forward', () => {
  it('should return 403 when forward is disabled (test env)', async () => {
    const res = await request(createApp())
      .post('/v1/interface-data-api/forward')
      .send({
        document: 'web/TokenSpotPrice.graphql',
        operationName: 'TokenSpotPrice',
        variables: { chain: 'ETHEREUM', address: null },
      })
    expect(res.status).toBe(403)
    expect(res.body.errors?.[0]?.message).toMatch(/disabled/i)
  })

  it('should return GraphQL-style 400 when body is not valid JSON', async () => {
    const res = await request(createApp())
      .post('/v1/interface-data-api/forward')
      .set('Content-Type', 'application/json')
      .send("{'document':'web/latestSubgraphBlock.graphql'}")
    expect(res.status).toBe(400)
    expect(res.body.errors?.[0]?.message).toMatch(/Invalid JSON body/i)
    expect(res.body.errors?.[0]?.extensions?.code).toBe('INVALID_JSON')
  })

  it('replays problematic ActivityWeb request and locks zero-rounded quantity fix', async () => {
    const originalNodeEnv = process.env.NODE_ENV
    const originalForwardEnabled = process.env.INTERFACE_DATA_API_FORWARD_ENABLED
    const originalUpstreamUrl = process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL
    const originalJestWorkerId = process.env.JEST_WORKER_ID

    process.env.NODE_ENV = 'development'
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED = 'true'
    process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL = 'https://example.invalid/graphql'
    delete process.env.JEST_WORKER_ID

    const upstreamBody = {
      data: {
        portfolios: [
          {
            id: 'p1',
            ownerAddress: '0xabc',
            assetActivities: [
              {
                id: 'a1',
                timestamp: 1710000000,
                chain: 'ETHEREUM',
                details: {
                  __typename: 'SwapOrderDetails',
                  id: 'o1',
                  offerer: '0xabc',
                  hash: '0xhash',
                  orderStatus: 'OPEN',
                  expiry: 1710003600,
                  swapOrderType: 'DUTCH_V3',
                  encodedOrder: '0xencoded',
                  inputToken: { id: 't1', symbol: 'WETH', address: '0x1', decimals: 18, chain: 'ETHEREUM' },
                  inputTokenQuantity: '0.000000',
                  outputToken: { id: 't2', symbol: 'USDC', address: '0x2', decimals: 6, chain: 'ETHEREUM' },
                  outputTokenQuantity: '0.000000',
                },
              },
            ],
          },
        ],
      },
    }
    const upstreamRawInput = upstreamBody.data.portfolios[0].assetActivities[0].details.inputTokenQuantity

    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({
      status: 200,
      data: upstreamBody,
    } as never)

    try {
      const requestBody = {
        // Replays the same class of request body that triggered this issue in activity flow.
        document: 'web/activity.graphql',
        operationName: 'ActivityWeb',
        variables: {
          account: '0xabc',
          chains: ['ETHEREUM'],
          onRampTransactionIDs: [],
          offRampTransactionIDs: [],
          includeOffChain: true,
        },
      }

      const res = await request(createApp()).post('/v1/interface-data-api/forward').send(requestBody)

      expect(res.status).toBe(200)
      expect(postSpy).toHaveBeenCalledTimes(1)
      const details = res.body?.data?.portfolios?.[0]?.assetActivities?.[0]?.details

      // Lock before/after difference: upstream raw "0.000000" must be normalized by backend.
      expect(upstreamRawInput).toBe('0.000000')
      expect(details.inputTokenQuantity).toBe('0.000000000000000001')
      // 6-decimal token stays unchanged to avoid semantic drift for true fixed-precision values.
      expect(details.outputTokenQuantity).toBe('0.000000')
    } finally {
      postSpy.mockRestore()
      process.env.NODE_ENV = originalNodeEnv
      process.env.INTERFACE_DATA_API_FORWARD_ENABLED = originalForwardEnabled
      process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL = originalUpstreamUrl
      if (originalJestWorkerId === undefined) {
        delete process.env.JEST_WORKER_ID
      } else {
        process.env.JEST_WORKER_ID = originalJestWorkerId
      }
    }
  })
})
