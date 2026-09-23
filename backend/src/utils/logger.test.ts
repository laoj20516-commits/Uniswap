/**
 * Winston transport policy: Jest/Vitest never attach File/DailyRotate (see isUnitTestRuntime).
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import winston from 'winston'
import DailyRotateFile from 'winston-daily-rotate-file'
import { isBrokenPipeError } from 'utilities/src/environment/brokenPipeGuard.js'

describe('backend logger transports', () => {
  const savedNodeEnv = process.env.NODE_ENV
  const savedQuietStartup = process.env.BACKEND_CLI_QUIET_STARTUP

  afterEach(() => {
    if (savedNodeEnv === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = savedNodeEnv
    }
    if (savedQuietStartup === undefined) {
      delete process.env.BACKEND_CLI_QUIET_STARTUP
    } else {
      process.env.BACKEND_CLI_QUIET_STARTUP = savedQuietStartup
    }
    jest.resetModules()
  })

  it('should not attach File/DailyRotate transports when NODE_ENV=production inside Jest worker', async () => {
    jest.resetModules()
    process.env.NODE_ENV = 'production'
    expect(process.env.JEST_WORKER_ID).toBeDefined()

    await import('../config/env.js')
    const { getLogger, closeWinstonTransports } = await import('./logger.js')
    const transports = getLogger().transports ?? []
    const hasDiskTransport = transports.some(
      (t) =>
        t instanceof DailyRotateFile ||
        t instanceof winston.transports.File ||
        t.constructor.name === 'DailyRotateFile' ||
        t.constructor.name === 'File',
    )
    expect(hasDiskTransport).toBe(false)
    closeWinstonTransports()
  })

  it('should keep bootstrap logger silent inside Jest worker', async () => {
    jest.resetModules()
    process.env.NODE_ENV = 'development'
    delete process.env.BACKEND_CLI_QUIET_STARTUP
    expect(process.env.JEST_WORKER_ID).toBeDefined()

    const { getBootstrapLogger } = await import('./logger.js')
    expect(getBootstrapLogger().level).toBe('silent')
  })

  it('should detect broken pipe errors for winston filtering', () => {
    expect(isBrokenPipeError({ code: 'EPIPE' })).toBe(true)
    expect(isBrokenPipeError(new Error('other'))).toBe(false)
  })
})

describe('isIntentionalHttpReadinessProbe503', () => {
  it('should treat /health/explore 503 as intentional readiness', async () => {
    const { isIntentionalHttpReadinessProbe503 } = await import('./logger.js')
    expect(isIntentionalHttpReadinessProbe503({ path: '/health/explore' }, 503)).toBe(true)
    expect(isIntentionalHttpReadinessProbe503({ path: '/health' }, 503)).toBe(true)
    expect(isIntentionalHttpReadinessProbe503({ path: '/v1/graphql' }, 503)).toBe(false)
    expect(isIntentionalHttpReadinessProbe503({ path: '/health/explore' }, 500)).toBe(false)
  })
})

describe('isExpectedSparseWebTokenLogo404', () => {
  it('should treat missing /web/token-logos files as expected sparse-mirror 404', async () => {
    const { isExpectedSparseWebTokenLogo404 } = await import('./logger.js')
    expect(
      isExpectedSparseWebTokenLogo404(
        { path: '/web/token-logos/8453_0x9aaae745cf2830fb8ddc6248b17436dc3a5e701c.png' },
        404,
      ),
    ).toBe(true)
    expect(isExpectedSparseWebTokenLogo404({ path: '/token-logos/1_0xabc.png' }, 404)).toBe(true)
    expect(isExpectedSparseWebTokenLogo404({ path: '/web/token-logos/missing.png' }, 500)).toBe(false)
    expect(isExpectedSparseWebTokenLogo404({ path: '/api/quote' }, 404)).toBe(false)
  })
})

describe('request id / duration log helpers', () => {
  it('should reject invalid inbound request IDs', async () => {
    const { normalizeInboundRequestId } = await import('./logger.js')
    expect(normalizeInboundRequestId('req_abc_123')).toBe('req_abc_123')
    expect(normalizeInboundRequestId(['req_ok', 'req_other'])).toBe('req_ok')
    expect(normalizeInboundRequestId('')).toBeUndefined()
    expect(normalizeInboundRequestId('bad id with spaces')).toBeUndefined()
    expect(normalizeInboundRequestId('x'.repeat(200))).toBeUndefined()
    expect(normalizeInboundRequestId({ id: 'nope' })).toBeUndefined()
  })

  it('should display unique fragments for concurrent timestamp-prefixed IDs', async () => {
    const { formatIdForDevLog } = await import('./logger.js')
    const a = formatIdForDevLog('req_1786770012345_alpha9xyz')
    const b = formatIdForDevLog('req_1786770012345_beta8wvu')
    expect(a).toBe('alpha9xyz')
    expect(b).toBe('beta8wvu')
    expect(a).not.toBe(b)

    const c = formatIdForDevLog('req_gamma7trs_1786770012345')
    const d = formatIdForDevLog('req_delta6opq_1786770012345')
    expect(c).toBe('gamma7trs')
    expect(d).toBe('delta6opq')
    expect(c).not.toBe(d)
  })

  it('should format duration as a single ms suffix', async () => {
    const { formatDurationMsForDevLog } = await import('./logger.js')
    expect(formatDurationMsForDevLog(6429)).toBe('6429ms')
    expect(formatDurationMsForDevLog(6429.7)).toBe('6430ms')
    expect(formatDurationMsForDevLog('6429')).toBe('6429ms')
    expect(formatDurationMsForDevLog('6429ms')).toBe('6429ms')
    expect(formatDurationMsForDevLog('6429msms')).toBeUndefined()
    expect(formatDurationMsForDevLog(undefined)).toBeUndefined()
  })

  it('should coerce Slow Request threshold to a finite number in range', async () => {
    const { resolveSlowHttpWarningThresholdMs } = await import('./logger.js')
    expect(resolveSlowHttpWarningThresholdMs(5000)).toBe(5000)
    expect(resolveSlowHttpWarningThresholdMs('5000')).toBe(5000)
    expect(resolveSlowHttpWarningThresholdMs('not-a-number')).toBe(5000)
    expect(resolveSlowHttpWarningThresholdMs(50)).toBe(5000)
    expect(resolveSlowHttpWarningThresholdMs(200_000)).toBe(5000)
  })

  it('should format Slow Request message without ms>ms digit corruption', async () => {
    const { formatSlowRequestDetectedMessage } = await import('./logger.js')
    expect(
      formatSlowRequestDetectedMessage({
        method: 'POST',
        url: '/v1/graphql',
        durationMs: 5480,
        thresholdMs: 5000,
      }),
    ).toBe('Slow Request Detected: POST /v1/graphql (durationMs=5480, thresholdMs=5000)')
    expect(
      formatSlowRequestDetectedMessage({
        method: 'GET',
        url: '/explore/tokens/ethereum/NATIVE',
        durationMs: 6908,
        thresholdMs: 5000,
      }),
    ).toBe(
      'Slow Request Detected: GET /explore/tokens/ethereum/NATIVE (durationMs=6908, thresholdMs=5000)',
    )
    expect(
      formatSlowRequestDetectedMessage({
        method: 'POST',
        url: '/api/trading/v1/quote',
        durationMs: 11300,
        thresholdMs: 5000,
      }),
    ).toBe(
      'Slow Request Detected: POST /api/trading/v1/quote (durationMs=11300, thresholdMs=5000)',
    )
  })

  it('should attach transport IDs and preserve originalUrl through finish', async () => {
    await import('../config/env.js')
    const { requestLogger } = await import('./logger.js')

    const headers: Record<string, string> = {}
    const req: any = {
      method: 'POST',
      url: '/api/trading/v1/graphql',
      originalUrl: '/api/trading/v1/graphql',
      path: '/api/trading/v1/graphql',
      baseUrl: '',
      headers: {},
      get: (name: string) => (name === 'User-Agent' ? 'jest' : undefined),
      ip: '127.0.0.1',
      connection: { remoteAddress: '127.0.0.1' },
    }
    let finishHandler: (() => void) | undefined
    const res: any = {
      statusCode: 200,
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v
      },
      get: () => undefined,
      once: (event: string, cb: () => void) => {
        if (event === 'finish') {
          finishHandler = cb
        }
      },
      on: (event: string, cb: () => void) => {
        if (event === 'finish') {
          finishHandler = cb
        }
      },
    }

    await new Promise<void>((resolve) => {
      requestLogger(req, res, () => resolve())
    })

    expect(typeof req.requestId).toBe('string')
    expect(req.requestId.length).toBeGreaterThan(8)
    expect(req.headers['x-request-id']).toBe(req.requestId)
    expect(headers['x-request-id']).toBe(req.requestId)
    expect(req.correlationId).toBe(req.requestId)

    // Simulate Express mutating req.url under a mounted router before finish.
    req.url = '/'
    req.path = '/'
    expect(finishHandler).toBeDefined()
    finishHandler!()
  })
})
