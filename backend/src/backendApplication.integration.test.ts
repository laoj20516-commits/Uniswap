/**
 * 从 `index.ts` 装配的完整 Express 应用集成测试：真实路由与模块（无 jest.mock 替换 statsig/health 等）。
 * 依赖 {@link createBackendApplicationForTests}；进程入口检测避免加载本文件时执行 `main().listen`。
 *
 * Run: `yarn test --runTestsByPath src/backendApplication.integration.test.ts` (from backend/)
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals'
import type { Express } from 'express'
import request from 'supertest'

import { getBackendGraphQLHttpPath } from './graphql/graphqlHttpPath.js'
import { stopApolloServer } from './graphql/server.js'
import { clearFeatureFlagCache } from './routes/statsig.js'

jest.setTimeout(180_000)

describe('index.ts — createBackendApplicationForTests (real Express assembly)', () => {
  let app: Express

  beforeAll(async () => {
    const { createBackendApplicationForTests } = await import('./index.js')
    const bundle = await createBackendApplicationForTests()
    app = bundle.app
  }, 180_000)

  afterAll(async () => {
    clearFeatureFlagCache()
    await stopApolloServer()
  })

  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health').expect(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('GET /healthz returns ok', async () => {
    const res = await request(app).get('/healthz').expect(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('Statsig: POST /v1/statsig-proxy/initialize returns gates (real statsig router from index mount)', async () => {
    const res = await request(app)
      .post('/v1/statsig-proxy/initialize')
      .send({
        user: { userID: 'index-integration-test', statsigEnvironment: { tier: 'development' } },
        hash: 'djb2',
        deltasResponseRequested: false,
      })
      .expect(200)
    expect(res.body.feature_gates.pool_search).toBeDefined()
    expect(res.body.feature_gates['mev-blocker']).toBeDefined()
    expect(res.body.feature_gates.gql_token_lists).toBeDefined()
    expect(res.body.has_updates).toBe(true)
  })

  it('Statsig: GET /v1/statsig-proxy/sdk-config matches local contract', async () => {
    const res = await request(app).get('/v1/statsig-proxy/sdk-config').expect(200)
    expect(res.body.clientKey).toBe('local-statsig-dev-client-key')
    expect(res.body.proxyUrl).toBe('/v1/statsig-proxy')
    expect(Array.isArray(res.body.statsigEnvironmentTiers)).toBe(true)
  })

  it('GET /v2/trade/api.json — real file path or 404 (OpenAPI)', async () => {
    const res = await request(app).get('/v2/trade/api.json')
    expect([200, 404]).toContain(res.status)
    expect(res.status === 404 || /json/i.test(String(res.headers['content-type'] ?? ''))).toBe(true)
  })

  it('POST /api/v1/gas-fee returns 400 for invalid body (route mounted before gateway)', async () => {
    const res = await request(app).post('/api/v1/gas-fee').send({}).expect(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /api/trading/v1/quote returns 400 for partial body (trading router mounted)', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({ tokenInChainId: 1, tokenOutChainId: 1 })
      .expect(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it(`POST ${getBackendGraphQLHttpPath()} executes __typename (Apollo mounted)`, async () => {
    const res = await request(app)
      .post(getBackendGraphQLHttpPath())
      .set('Content-Type', 'application/json')
      .send({ query: 'query ParityProbe { __typename }' })
      .expect(200)
    expect(res.body.data).toEqual({ __typename: 'Query' })
    expect(res.body.errors).toBeUndefined()
  })
})
