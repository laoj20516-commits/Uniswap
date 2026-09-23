import { Status, type Payload } from '@amplitude/analytics-types'
import type { Server } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  ANONYMOUS_DEVICE_ID,
  ApplicationTransport,
  getProcessedEvent,
  OriginApplication,
} from 'utilities/src/telemetry/analytics/analyticsIntegration'

/** Minimal Amplitude-style payload accepted by {@link ApplicationTransport.send}. */
const minimalPayload: Payload = { api_key: 'integration-test', events: [] }

function listenRandomPort(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo | null
      if (addr && typeof addr.port === 'number') {
        resolve(addr.port)
      } else {
        reject(new Error('Could not read server port'))
      }
    })
    server.on('error', reject)
  })
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()))
  })
}

describe('telemetry analytics integration (real HTTP + real module graph)', () => {
  it('ApplicationTransport posts to a real server with x-origin-application and parses success', async () => {
    let sawOrigin: string | undefined
    const server = createServer((req, res) => {
      sawOrigin = req.headers['x-origin-application'] as string | undefined
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ code: 200, events_ingested: 0 }))
    })

    const port = await listenRandomPort(server)
    const transport = new ApplicationTransport({
      serverUrl: `http://127.0.0.1:${port}/`,
      appOrigin: OriginApplication.EXTENSION,
    })

    try {
      const result = await transport.send('', minimalPayload)
      expect(sawOrigin).toBe(OriginApplication.EXTENSION)
      expect(result?.status).toBe(Status.Success)
    } finally {
      await closeServer(server)
    }
  })

  it('ApplicationTransport forwards Origin-Country to reportOriginCountry once', async () => {
    const countries: string[] = []
    const server = createServer((_req, res) => {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Origin-Country': 'US',
      })
      res.end(JSON.stringify({ code: 200 }))
    })

    const port = await listenRandomPort(server)
    const transport = new ApplicationTransport({
      serverUrl: `http://127.0.0.1:${port}/`,
      appOrigin: OriginApplication.INTERFACE,
      reportOriginCountry: (c: string): void => {
        countries.push(c)
      },
    })

    try {
      await transport.send('', minimalPayload)
      await transport.send('', minimalPayload)
      expect(countries).toEqual(['US'])
    } finally {
      await closeServer(server)
    }
  })

  it('ApplicationTransport applies originOverride and appBuild headers', async () => {
    const headers: Record<string, string | string[] | undefined> = {}
    const server = createServer((req, res) => {
      headers['x-origin-application'] = req.headers['x-origin-application']
      headers.origin = req.headers.origin
      headers['x-application-build'] = req.headers['x-application-build']
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ code: 200 }))
    })

    const port = await listenRandomPort(server)
    const transport = new ApplicationTransport({
      serverUrl: `http://127.0.0.1:${port}/`,
      appOrigin: OriginApplication.MOBILE,
      originOverride: 'https://app.uniswap.org',
      appBuild: 'org.uniswap.mobile',
    })

    try {
      await transport.send('', minimalPayload)
      expect(headers['x-origin-application']).toBe(OriginApplication.MOBILE)
      expect(headers.origin).toBe('https://app.uniswap.org')
      expect(headers['x-application-build']).toBe('org.uniswap.mobile')
    } finally {
      await closeServer(server)
    }
  })

  it('ApplicationTransport returns null on non-OK HTTP without throwing', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(502)
      res.end()
    })

    const port = await listenRandomPort(server)
    const transport = new ApplicationTransport({
      serverUrl: `http://127.0.0.1:${port}/`,
      appOrigin: OriginApplication.INTERFACE,
    })

    try {
      await expect(transport.send('', minimalPayload)).resolves.toBeNull()
    } finally {
      await closeServer(server)
    }
  })

  it('getProcessedEvent passes through when testnet mode is off', () => {
    expect(
      getProcessedEvent({
        eventName: 'Test',
        eventProperties: { k: 1 },
        testnetModeConfig: undefined,
        isTestnetMode: false,
      }),
    ).toEqual({ eventName: 'Test', eventProperties: { k: 1 } })
  })

  it('getProcessedEvent aggregates allowlisted events when testnet mode is on', () => {
    expect(
      getProcessedEvent({
        eventName: 'Allowed',
        eventProperties: { a: 1 },
        testnetModeConfig: {
          aggregateEventName: 'Testnet Aggregate',
          passthroughAllowlistEvents: [],
          allowlistEvents: ['Allowed'],
        },
        isTestnetMode: true,
      }),
    ).toEqual({
      eventName: 'Testnet Aggregate',
      eventProperties: { a: 1, eventName: 'Allowed' },
    })
  })

  it('ANONYMOUS_DEVICE_ID and OriginApplication are stable local constants', () => {
    expect(ANONYMOUS_DEVICE_ID).toBe('anonymous_uniswap_user')
    expect(OriginApplication.EXTENSION).toBe('extension')
    expect(OriginApplication.MOBILE).toBe('mobile-analytics-uniswap')
  })
})
