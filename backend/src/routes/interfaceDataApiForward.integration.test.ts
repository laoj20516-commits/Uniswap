/**
 * POST /v1/interface-data-api/forward — disabled under Jest (readInterfaceDataApiForwardEnv).
 */
import express from 'express'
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
})
