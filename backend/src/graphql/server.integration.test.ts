/**
 * GraphQL `server.ts` 生产路径集成测试：真实 Express + `getApolloMiddleware()` + Apollo executeHTTPGraphQLRequest。
 *
 * 比 `graphql.integration.test.ts`（仅校验占位中间件）更贴近线上；首次会启动 Apollo 与 UnifiedDataSourceManager.initialize()，较慢。
 *
 * 建议：`node scripts/run-jest.mjs --runTestsByPath src/graphql/server.integration.test.ts --runInBand`
 */
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'
import {
  getApolloMiddleware,
  getGraphQLSchema,
  stopApolloServer,
} from './server.js'

jest.setTimeout(120_000)

describe('getGraphQLSchema (executable schema)', () => {
  it('should build schema with Query root type', () => {
    const schema = getGraphQLSchema()
    expect(schema.getQueryType()?.name).toBe('Query')
    expect(schema.getMutationType()?.name).toBe('Mutation')
  })
})

describe('POST /v1/graphql (Apollo middleware integration)', () => {
  let app: Express

  beforeAll(async () => {
    app = express()
    app.use(express.json({ limit: '2mb' }))
    const apolloMiddleware = await getApolloMiddleware()
    app.use('/v1/graphql', apolloMiddleware)
    // POST 非 GraphQL 路径或 middleware 放行 next() 时的兜底
    app.use('/v1/graphql', (_req, res) => {
      res.status(404).json({ errors: [{ message: 'GraphQL route not handled', extensions: { code: 'NOT_FOUND' } }] })
    })
  })

  afterAll(async () => {
    await stopApolloServer()
  })

  it('should return 200 and execute query { __typename }', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query IntrospectRoot { __typename }',
        operationName: 'IntrospectRoot',
      })
      .expect(200)

    expect(res.body).toHaveProperty('data')
    expect(res.body.data).toEqual({ __typename: 'Query' })
    expect(res.body.errors).toBeUndefined()
  })

  it('should execute smoke Query fields (isV3SubgraphStale null for SOLANA — no V3 subgraph semantics)', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: `
          query SmokeQueryResolvers {
            subgraphDataSources
            v3StaleSolana: isV3SubgraphStale(chain: SOLANA)
            v3StaleUnknown: isV3SubgraphStale(chain: UNKNOWN_CHAIN)
          }
        `,
        operationName: 'SmokeQueryResolvers',
      })
      .expect(200)

    expect(res.body.errors).toBeUndefined()
    expect(res.body.data).toBeDefined()
    expect(res.body.data).toHaveProperty('subgraphDataSources')
    expect(res.body.data.v3StaleSolana).toBeNull()
    expect(res.body.data.v3StaleUnknown).toBeNull()
  })

  it('should execute dailyProtocolTvl (Solana → [] locally) and convert (zero amount → Amount)', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: `
          query SmokeProtocolAndConvert {
            tvl: dailyProtocolTvl(chain: SOLANA, version: V3) {
              timestamp
              value
            }
            conv: convert(fromAmount: { currency: ETH, value: 0 }, toCurrency: USD) {
              value
              currency
            }
          }
        `,
        operationName: 'SmokeProtocolAndConvert',
      })
      .expect(200)

    expect(res.body.errors).toBeUndefined()
    expect(Array.isArray(res.body.data?.tvl)).toBe(true)
    expect(res.body.data.tvl).toEqual([])
    expect(res.body.data?.conv).toMatchObject({
      value: 0,
      currency: 'USD',
    })
  })

  it('should return GraphQL errors in body for invalid field (HTTP 200 or 400 per Apollo)', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query BadField { thisFieldDoesNotExistOnQuery }',
        operationName: 'BadField',
      })

    expect([200, 400]).toContain(res.status)
    expect(res.body.errors).toBeDefined()
    expect(Array.isArray(res.body.errors)).toBe(true)
    expect(res.body.errors.length).toBeGreaterThan(0)
    expect(String(res.body.errors[0].message)).toMatch(/cannot query field|unknown field|Field|Cannot query field/i)
  })

  it('should accept extra variables for server context (logLevel, subgraphQueryTimeout) without declaring them in the document', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query WithCtx { __typename }',
        operationName: 'WithCtx',
        variables: {
          logLevel: 'off',
          subgraphQueryTimeout: 30000,
        },
      })
      .expect(200)

    expect(res.body.errors).toBeUndefined()
    expect(res.body.data?.__typename).toBe('Query')
  })

  it('should return 400 when graphQLHttpRequestGuards reject excessive variable nesting', async () => {
    let deep: Record<string, unknown> = { x: 1 }
    for (let i = 0; i < 30; i++) {
      deep = { nest: deep }
    }
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query DeepVars { __typename }',
        variables: deep,
      })
      .expect(400)

    expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST')
    expect(String(res.body.errors?.[0]?.message)).toMatch(/depth|nesting/i)
  })

  it('should return 400 when query and operationName are both missing', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({ variables: {} })
      .expect(400)

    expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST')
    expect(String(res.body.errors?.[0]?.message)).toContain('Missing required field')
  })

  it('should return 400 when body is not a JSON object', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send([])
      .expect(400)

    expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST')
  })

  it('should return 400 when graphQLHttpRequestGuards reject variables shape', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query T { __typename }',
        variables: [] as unknown as Record<string, unknown>,
      })
      .expect(400)

    expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST')
    expect(String(res.body.errors?.[0]?.message)).toMatch(/variables/i)
  })

  it('should normalize variables from JSON string and still execute', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query T { __typename }',
        variables: JSON.stringify({ chain: 'ETHEREUM' }),
      })
      .expect(200)

    expect(res.body.data?.__typename).toBe('Query')
  })

  it('should pass non-POST to next (404 from fallback handler)', async () => {
    const res = await request(app).get('/v1/graphql').expect(404)
    expect(res.body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })
})
