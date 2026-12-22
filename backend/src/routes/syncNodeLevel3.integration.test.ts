import { describe, expect, it, jest } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import { createSyncNodeLevel3Router } from './syncNodeLevel3.js'

jest.mock('./syncNodeProxy.js', () => ({
  requireCsrf: (_req: unknown, _res: unknown, next: () => void) => next(),
  badRequest: (
    res: { status: (n: number) => { json: (b: unknown) => void } },
    error: { issues: { path: PropertyKey[] }[] },
  ) => {
    res.status(400).json({ error: 'Invalid request', issues: error.issues.map((issue) => issue.path.join('.')) })
  },
}))

const CONFIG: SyncNodeDelegateProxyConfig = {
  apiUrl: 'http://syncnode.test',
  internalApiKey: 'internal-key-0123456789abcdef',
  chainId: 11155111,
  token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  requiredAmount: 1000000n,
  bootstrapTimeoutMs: 180_000,
  limits: { windowMs: 3_600_000, perIp: 10, perOwner: 3, global: 100 },
}

function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/syncnode/level3', createSyncNodeLevel3Router(CONFIG))
  return app
}

describe('syncNodeLevel3', () => {
  it('should report Level 3 unsupported while Phase 0 allowlist is empty', async () => {
    const res = await request(createApp()).get('/api/syncnode/level3/config').expect(200)
    expect(res.body.level3WalletSupport).toBe('unsupported')
    expect(res.body.phase0AllowlistEmpty).toBe(true)
  })

  it('should return unsupported capabilities for an owner without claiming MetaMask support', async () => {
    const owner = '0x87F0961C6E4e40948B222d247d7cCB102629A059'
    const res = await request(createApp())
      .post('/api/syncnode/level3/capabilities')
      .send({ owner, chainId: 11155111 })
      .expect(200)
    expect(res.body.support).toBe('unsupported')
    expect(res.body.executionAccount).toBe(owner)
    expect(res.body.delegateImplementation).toBeNull()
  })

  it('should refuse to issue a Level 3 plan until Phase 0 passes', async () => {
    const res = await request(createApp())
      .post('/api/syncnode/level3/plan')
      .send({ owner: '0x87F0961C6E4e40948B222d247d7cCB102629A059', chainId: 11155111 })
      .expect(422)
    expect(res.body.error).toBe('LEVEL3_WALLET_UNSUPPORTED')
  })
})
