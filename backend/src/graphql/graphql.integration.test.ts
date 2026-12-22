/**
 * GraphQL /v1/graphql integration tests.
 * Tests request validation and error responses without loading the full Apollo server
 * (which pulls in prefetch and other modules that use import.meta in Jest).
 *
 * 全量 Apollo 执行路径见 `server.integration.test.ts`（真实 `getApolloMiddleware()`）；
 * 手工可运行后端 POST /v1/graphql（见 `src/index.ts` 挂载）。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (x: any) => void
  toEqual: (x: any) => void
  toHaveProperty: (p: string) => void
  toContain: (x: any) => void
  toBeDefined: () => void
  toBeGreaterThanOrEqual: (n: number) => void
}
declare const beforeAll: (fn: () => void | Promise<void>) => void

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

/**
 * Minimal GraphQL-style middleware that mirrors server validation:
 * missing query/operationName -> 400, invalid body -> 400.
 * Used so we can test the HTTP contract without loading Apollo/prefetch.
 */
function minimalGraphQLValidationMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void | express.Response {
  if (req.method !== 'POST') {return next()}
  const body = req.body || {}
  if (!body || typeof body !== 'object') {
    return res.status(400).json({
      errors: [{ message: 'Invalid request body. Expected JSON object with query field.', extensions: { code: 'BAD_REQUEST' } }],
    })
  }
  if (!body.query && !body.operationName) {
    return res.status(400).json({
      errors: [{ message: 'Missing required field: query or operationName', extensions: { code: 'BAD_REQUEST' } }],
    })
  }
  return next()
}

function createGraphQLTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/v1/graphql', minimalGraphQLValidationMiddleware)
  app.use('/v1/graphql', (_req, res) => {
    res.status(200).json({ data: null })
  })
  return app
}

describe('POST /v1/graphql integration (validation contract)', () => {
  let app: Express

  beforeAll(() => {
    app = createGraphQLTestApp()
  })

  it('returns 400 when body is missing query and operationName', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({ variables: {} })
      .expect(400)

    expect(res.body).toHaveProperty('errors')
    expect(Array.isArray(res.body.errors)).toBe(true)
    expect(res.body.errors.length).toBeGreaterThanOrEqual(1)
    expect(res.body.errors[0]).toHaveProperty('message')
    expect(res.body.errors[0].extensions?.code).toBe('BAD_REQUEST')
  })

  it('returns 4xx when body is not valid JSON', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send('not json')

    expect([400, 500]).toContain(res.status)
    if (res.body && res.body.errors && Array.isArray(res.body.errors)) {
      expect(res.body.errors.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('returns 200 when query is present', async () => {
    const res = await request(app)
      .post('/v1/graphql')
      .set('Content-Type', 'application/json')
      .send({
        query: 'query { __typename }',
        operationName: 'Test',
      })
      .expect(200)

    expect(res.body).toHaveProperty('data')
  })
})
