import { afterEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import {
  createConnectRpcCatchAllMiddleware,
  shouldProxyUnregisteredConnectRpcToOfficial,
} from './proxy.js'

describe('ConnectRPC catch-all proxy policy', () => {
  const saved = process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
    } else {
      process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL = saved
    }
  })

  it('should default to fail-closed (no production proxy)', () => {
    delete process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
    expect(shouldProxyUnregisteredConnectRpcToOfficial()).toBe(false)
  })

  it('should enable production proxy only when explicitly opted in', () => {
    process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL = '1'
    expect(shouldProxyUnregisteredConnectRpcToOfficial()).toBe(true)
    process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL = 'true'
    expect(shouldProxyUnregisteredConnectRpcToOfficial()).toBe(true)
  })

  it('should return 404 for unregistered endpoints when fail-closed', async () => {
    delete process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
    const app = express()
    app.use('/v2', createConnectRpcCatchAllMiddleware())

    const res = await request(app)
      .post('/v2/uniswap.example.v1.ExampleService/UnknownMethod')
      .send({})
      .expect(404)

    expect(res.body.code).toBe('UNIMPLEMENTED')
    expect(res.body.message).toContain('UnknownMethod')
  })
})
