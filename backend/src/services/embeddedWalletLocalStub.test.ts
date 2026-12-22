import { describe, it, expect } from '@jest/globals'
import type { Request } from 'express'
import { tryEmbeddedWalletLocalStub } from './embeddedWalletLocalStub.js'

function makeReq(partial: Partial<Request>): Request {
  return partial as Request
}

describe('embeddedWalletLocalStub', () => {
  it('should return 204 for OPTIONS when stub enabled', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({ method: 'OPTIONS', headers: {} })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r).not.toBeNull()
    expect(r?.status).toBe(204)
    expect(r?.headers['access-control-allow-origin']).toBe('*')
  })

  it('should return 400 for POST Challenge when Origin missing', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { type: 1 },
      headers: {},
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r?.status).toBe(400)
    expect(r?.body).toContain('Origin')
  })
})
