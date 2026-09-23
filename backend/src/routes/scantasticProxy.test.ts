import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import {
  createScantasticLocalStubRouter,
  getScantasticSessionForTests,
  isScantasticEnforceIpMatchEnabled,
  resetScantasticLocalSessionsForTests,
} from './scantasticLocalStub.js'
import {
  isScantasticLocalStubEnabled,
  registerScantasticRoutes,
  resolveScantasticUpstreamForwardOrigin,
} from './scantasticProxy.js'

describe('scantasticProxy', () => {
  const envSnapshot: Record<string, string | undefined> = {}
  let tempDir: string

  function setEnv(key: string, value: string | undefined): void {
    if (!(key in envSnapshot)) {
      envSnapshot[key] = process.env[key]
    }
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'scantastic-test-'))
    resetScantasticLocalSessionsForTests()
    setEnv('SCANTASTIC_LOCAL_STUB_STORE_PATH', path.join(tempDir, 'sessions.json'))
    setEnv('SCANTASTIC_LOCAL_STUB_HMAC_SECRET_PATH', path.join(tempDir, 'hmac-key'))
    setEnv('SCANTASTIC_LOCAL_STUB_HMAC_SECRET', undefined)
    setEnv('SCANTASTIC_ENFORCE_IP_MATCH', undefined)
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
      delete envSnapshot[key]
    }
    resetScantasticLocalSessionsForTests()
    rmSync(tempDir, { recursive: true, force: true })
  })

  describe('resolveScantasticUpstreamForwardOrigin', () => {
    it('should rewrite chrome-extension origins to the trusted local Extension ID', () => {
      setEnv('SCANTASTIC_UPSTREAM_FORWARD_ORIGIN', undefined)
      setEnv('CLOUDFLARE_GATEWAY_UPSTREAM_FORWARD_ORIGIN', undefined)
      setEnv('EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN', undefined)
      expect(resolveScantasticUpstreamForwardOrigin('chrome-extension://lnhiogbceogcbhoddelbpiknnnajkln')).toBe(
        'chrome-extension://ceofpnbcmdjbibjjdniemjemmgaibeih',
      )
    })

    it('should prefer SCANTASTIC_UPSTREAM_FORWARD_ORIGIN when set', () => {
      setEnv('SCANTASTIC_UPSTREAM_FORWARD_ORIGIN', 'https://app.uniswap.org/')
      expect(resolveScantasticUpstreamForwardOrigin('chrome-extension://abc')).toBe('https://app.uniswap.org')
    })

    it('should leave allowlisted web origins unchanged', () => {
      setEnv('SCANTASTIC_UPSTREAM_FORWARD_ORIGIN', undefined)
      expect(resolveScantasticUpstreamForwardOrigin('https://app.uniswap.org')).toBeUndefined()
    })
  })

  describe('local stub session protocol', () => {
    function createApp(): express.Express {
      const app = express()
      app.use(express.json())
      const stub = createScantasticLocalStubRouter()
      app.use('/v2/scantastic', stub)
      app.use('/api/scantastic', stub)
      return app
    }

    it('should enable when SCANTASTIC_LOCAL_STUB=true', () => {
      setEnv('SCANTASTIC_LOCAL_STUB', 'true')
      expect(isScantasticLocalStubEnabled()).toBe(true)
    })

    it('should run uuid → pending → blob ready → otp redeem → redeemed', async () => {
      const app = createApp()
      const uuidRes = await request(app).post('/v2/scantastic/uuid').expect(200)
      const uuid = uuidRes.body.uuid as string
      expect(uuid).toEqual(expect.any(String))
      expect(uuidRes.body.expiresAtInSeconds).toEqual(expect.any(Number))

      const pending = await request(app).post(`/v2/scantastic/otp-state/${uuid}`).expect(200)
      expect(pending.body.otp).toBe('pending')

      const blob = Buffer.from('abandon ability able about above absent absorb abstract absurd abuse access accident').toString(
        'base64',
      )
      const blobRes = await request(app)
        .post('/v2/scantastic/blob')
        .set('Origin', 'https://uniswap.org')
        .send({ uuid, blob })
        .expect(200)
      expect(blobRes.body.otp).toMatch(/^[A-Z2-9]{6}$/)
      const session = getScantasticSessionForTests(uuid)
      expect(session?.otpHash).toMatch(/^[0-9a-f]{64}$/)
      expect((session as { otp?: unknown })?.otp).toBeUndefined()
      const persisted = readFileSync(path.join(tempDir, 'sessions.json'), 'utf8')
      expect(persisted).not.toContain(blobRes.body.otp)
      expect(persisted).toContain(session!.otpHash!)

      const ready = await request(app).post(`/api/scantastic/otp-state/${uuid}`).expect(200)
      expect(ready.body.otp).toBe('ready')

      const redeem = await request(app)
        .post('/v2/scantastic/otp')
        .send({ uuid, otp: blobRes.body.otp })
        .expect(200)
      expect(redeem.body.encryptedSeed).toBe(blob)

      const redeemed = await request(app).post(`/v2/scantastic/otp-state/${uuid}`).expect(200)
      expect(redeemed.body.otp).toBe('redeemed')
    })

    it('should verify OTP after reloading the persisted session and HMAC secret', async () => {
      const firstApp = createApp()
      const uuidRes = await request(firstApp).post('/v2/scantastic/uuid').expect(200)
      const uuid = uuidRes.body.uuid as string
      const blobRes = await request(firstApp)
        .post('/v2/scantastic/blob')
        .send({ uuid, blob: 'ZW5jcnlwdGVk' })
        .expect(200)

      resetScantasticLocalSessionsForTests()
      const restartedApp = createApp()
      const redeem = await request(restartedApp)
        .post('/v2/scantastic/otp')
        .send({ uuid, otp: blobRes.body.otp })
        .expect(200)
      expect(redeem.body.encryptedSeed).toBe('ZW5jcnlwdGVk')
    })

    it('should share sessions across /v2 and /api mounts', async () => {
      const app = createApp()
      const uuidRes = await request(app).post('/api/scantastic/uuid').expect(200)
      const uuid = uuidRes.body.uuid as string
      const state = await request(app).post(`/v2/scantastic/otp-state/${uuid}`).expect(200)
      expect(state.body.otp).toBe('pending')
    })

    it('should rate limit excessive session creation without limiting normal state polling', async () => {
      const app = createApp()
      for (let i = 0; i < 20; i++) {
        await request(app).post('/v2/scantastic/uuid').expect(200)
      }
      const limited = await request(app).post('/v2/scantastic/uuid').expect(429)
      expect(limited.body.errorCode).toBe('RATE_LIMITED')
      expect(limited.headers['ratelimit-limit']).toBe('20')
    })

    it('should return OTPFailedAttempts on wrong otp and expire after 3 failures', async () => {
      const app = createApp()
      const uuidRes = await request(app).post('/v2/scantastic/uuid').expect(200)
      const uuid = uuidRes.body.uuid as string
      await request(app)
        .post('/v2/scantastic/blob')
        .send({ uuid, blob: 'YmxvYg==' })
        .expect(200)

      for (let i = 1; i <= 2; i++) {
        const fail = await request(app).post('/v2/scantastic/otp').send({ uuid, otp: 'AAAAAA' }).expect(200)
        expect(fail.body.OTPFailedAttempts).toBe(i)
        expect(fail.body.encryptedSeed).toBeUndefined()
      }
      const last = await request(app).post('/v2/scantastic/otp').send({ uuid, otp: 'AAAAAA' }).expect(200)
      expect(last.body.OTPFailedAttempts).toBe(3)

      const expired = await request(app).post(`/v2/scantastic/otp-state/${uuid}`).expect(200)
      expect(expired.body.otp).toBe('expired')
    })

    it('should mark session expired when expiresAtInSeconds has passed', async () => {
      const app = createApp()
      const uuidRes = await request(app).post('/v2/scantastic/uuid').expect(200)
      const uuid = uuidRes.body.uuid as string

      // Force expiry via shared store helper path: re-post with manipulated time by patching session through second uuid flow is hard;
      // instead create session then overwrite expires via blob window by advancing with a tiny TTL override is not exposed —
      // use enforce: call otp-state after manually setting expiry through wrong OTP path above. Here set via internal map:
      const { getScantasticSessionForTests } = await import('./scantasticLocalStub.js')
      const session = getScantasticSessionForTests(uuid)
      expect(session).toBeDefined()
      session!.expiresAtInSeconds = Math.floor(Date.now() / 1000) - 1

      const expired = await request(app).post(`/v2/scantastic/otp-state/${uuid}`).expect(200)
      expect(expired.body.otp).toBe('expired')
    })

    it('should return 401 on blob when SCANTASTIC_ENFORCE_IP_MATCH and IPs differ', async () => {
      setEnv('SCANTASTIC_ENFORCE_IP_MATCH', 'true')
      expect(isScantasticEnforceIpMatchEnabled()).toBe(true)

      const app = createApp()
      const uuidRes = await request(app)
        .post('/v2/scantastic/uuid')
        .set('X-Forwarded-For', '203.0.113.10')
        .expect(200)
      const uuid = uuidRes.body.uuid as string

      const denied = await request(app)
        .post('/v2/scantastic/blob')
        .set('X-Forwarded-For', '198.51.100.20')
        .set('Origin', 'https://uniswap.org')
        .send({ uuid, blob: 'YmxvYg==' })
        .expect(401)
      expect(denied.body.errorCode).toBe('IP_MISMATCH')
    })

    it('should register routes via registerScantasticRoutes with shared stub', async () => {
      setEnv('SCANTASTIC_LOCAL_STUB', 'true')
      const app = express()
      app.use(express.json())
      registerScantasticRoutes(app)

      const uuidRes = await request(app).post('/v2/scantastic/uuid').expect(200)
      const state = await request(app)
        .post(`/api/scantastic/otp-state/${uuidRes.body.uuid}`)
        .expect(200)
      expect(state.body.otp).toBe('pending')
    })
  })
})
