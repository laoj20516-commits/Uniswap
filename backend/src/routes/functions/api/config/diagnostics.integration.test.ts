import { afterEach, describe, expect, it } from '@jest/globals'
import request from 'supertest'
import express from 'express'
import configDiagnosticsRouter from './diagnostics.js'

function createTestApp(): express.Express {
  const app = express()
  app.use(configDiagnosticsRouter)
  return app
}

describe('/api/config/diagnostics', () => {
  const savedNodeEnv = process.env.NODE_ENV

  afterEach(() => {
    if (savedNodeEnv === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = savedNodeEnv
    }
  })

  it('should return config diagnostics with GraphQL revalidation when X-Internal is set', async () => {
    const app = createTestApp()
    const res = await request(app)
      .get('/api/config/diagnostics')
      .set('X-Internal', 'true')
      .query({ revalidate: 'true', origin: 'http://127.0.0.1:4000' })
      .expect(200)

    expect(res.body).toMatchObject({
      version: '1.0',
      diagnostics: {
        nodeEnv: expect.any(String),
        graphqlEndpointConfigured: expect.any(Boolean),
        flags: expect.objectContaining({
          GRAPHQL_URL_OVERRIDE: expect.any(Boolean),
          REACT_APP_GRAPHQL_URL: expect.any(Boolean),
        }),
      },
      revalidation: {
        checkedAt: expect.any(String),
        endpoint: expect.any(String),
      },
    })
  })

  it('should return 403 outside development without X-Internal', async () => {
    process.env.NODE_ENV = 'production'
    const app = createTestApp()
    await request(app).get('/api/config/diagnostics').expect(403)
  })

  it('should allow production access with X-Internal header', async () => {
    process.env.NODE_ENV = 'production'
    const app = createTestApp()
    await request(app).get('/api/config/diagnostics').set('X-Internal', 'true').expect(200)
  })
})
