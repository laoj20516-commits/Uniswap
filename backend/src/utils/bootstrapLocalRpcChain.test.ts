import { afterEach, describe, expect, it } from '@jest/globals'
import http from 'node:http'
import {
  anvilPrepareReady,
  bootstrapLocalRpcChainIfEnabled,
  ethChainIdResponds,
  isAnvilPrepareReadyHttpResponse,
  parsePort,
  parseTimeoutMs,
  resolveAnvilPrepareReadyPort,
  resolvePrepareAnvilTestWalletsModuleUrl,
  rpcStubHealthy,
  rpcStubReady,
  waitForAnvil,
  waitForAnvilPrepareReady,
  waitForRpcStubReady,
} from './bootstrapLocalRpcChain.js'

const servers: http.Server[] = []

function startServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to get dynamic port'))
        return
      }
      servers.push(server)
      resolve({ server, port: addr.port })
    })
    server.on('error', reject)
  })
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0, servers.length).map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve())
        }),
    ),
  )
})

describe('bootstrapLocalRpcChain real-network helpers', () => {
  it('parsePort falls back on invalid input', () => {
    expect(parsePort(undefined, 8545)).toBe(8545)
    expect(parsePort('abc', 8545)).toBe(8545)
    expect(parsePort('-1', 8545)).toBe(8545)
    expect(parsePort('8546', 8545)).toBe(8546)
  })

  it('parseTimeoutMs falls back on invalid input', () => {
    expect(parseTimeoutMs(undefined, 90_000)).toBe(90_000)
    expect(parseTimeoutMs('0', 90_000)).toBe(90_000)
    expect(parseTimeoutMs('120000', 90_000)).toBe(120_000)
  })

  it('resolveAnvilPrepareReadyPort defaults mainnet 18545 and base 18546', () => {
    const prevE2e = process.env.ANVIL_E2E_READY_PORT
    const prevBase = process.env.ANVIL_BASE_READY_PORT
    delete process.env.ANVIL_E2E_READY_PORT
    delete process.env.ANVIL_BASE_READY_PORT
    try {
      expect(resolveAnvilPrepareReadyPort('mainnet')).toBe(18_545)
      expect(resolveAnvilPrepareReadyPort('base')).toBe(18_546)
    } finally {
      if (prevE2e === undefined) {
        delete process.env.ANVIL_E2E_READY_PORT
      } else {
        process.env.ANVIL_E2E_READY_PORT = prevE2e
      }
      if (prevBase === undefined) {
        delete process.env.ANVIL_BASE_READY_PORT
      } else {
        process.env.ANVIL_BASE_READY_PORT = prevBase
      }
    }
  })

  it('anvilPrepareReady accepts plain-text ok from GET /ready', async () => {
    const { port } = await startServer((req, res) => {
      if (req.url === '/ready' || req.url === '/ready/') {
        res.writeHead(200, { 'content-type': 'text/plain' })
        res.end('ok')
        return
      }
      res.writeHead(404).end()
    })
    await expect(anvilPrepareReady(port, 1500)).resolves.toBe(true)
  })

  it('anvilPrepareReady accepts mainnet checkForkState JSON { ok: true }', async () => {
    const { port } = await startServer((req, res) => {
      if (req.url === '/ready' || req.url === '/ready/') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            ok: true,
            mode: 'mainnet',
            forkStateConformance: { ok: true, details: {} },
          }),
        )
        return
      }
      res.writeHead(404).end()
    })
    await expect(anvilPrepareReady(port, 1500)).resolves.toBe(true)
  })

  it('anvilPrepareReady rejects JSON { ok: false } even with HTTP 200', async () => {
    const { port } = await startServer((req, res) => {
      if (req.url === '/ready') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false }))
        return
      }
      res.writeHead(404).end()
    })
    await expect(anvilPrepareReady(port, 1500)).resolves.toBe(false)
  })

  it('isAnvilPrepareReadyHttpResponse matches setupProxy probeAnvilE2eReady contract', () => {
    expect(isAnvilPrepareReadyHttpResponse(200, null, 'ok')).toBe(true)
    expect(isAnvilPrepareReadyHttpResponse(200, { ok: true }, '{"ok":true}')).toBe(true)
    expect(isAnvilPrepareReadyHttpResponse(200, { ok: false }, '{"ok":false}')).toBe(false)
    expect(isAnvilPrepareReadyHttpResponse(503, { ok: false }, '{"ok":false}')).toBe(false)
  })

  it('waitForAnvilPrepareReady returns ready when /ready appears', async () => {
    const reserve = await startServer((_req, res) => {
      res.writeHead(503).end()
    })
    const targetPort = reserve.port
    await new Promise<void>((resolve) => reserve.server.close(() => resolve()))
    servers.splice(servers.indexOf(reserve.server), 1)

    const startAt = Date.now()
    const pending = waitForAnvilPrepareReady({
      readyPort: targetPort,
      maxWaitMs: 8_000,
      chain: 'mainnet',
    })
    await new Promise((r) => setTimeout(r, 300))
    const { server } = await new Promise<{ server: http.Server }>((resolve, reject) => {
      const s = http.createServer((req, res) => {
        if (req.url === '/ready') {
          res.writeHead(200, { 'content-type': 'text/plain' })
          res.end('ok')
          return
        }
        res.writeHead(404).end()
      })
      s.listen(targetPort, '127.0.0.1', () => {
        servers.push(s)
        resolve({ server: s })
      })
      s.on('error', reject)
    })
    void server
    await expect(pending).resolves.toBe('ready')
    expect(Date.now() - startAt).toBeLessThan(8_000)
  })

  it('resolvePrepareAnvilTestWalletsModuleUrl uses file:// for ESM dynamic import', () => {
    const href = resolvePrepareAnvilTestWalletsModuleUrl('D:\\my-uniswap-interface-main')
    expect(href.startsWith('file://')).toBe(true)
    expect(href.replace(/\\/g, '/')).toContain('runPrepareAnvilTestWallets.mjs')
  })

  it('ethChainIdResponds returns true for real json-rpc style response', async () => {
    const { port } = await startServer((req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405).end()
        return
      }
      const chunks: Buffer[] = []
      req.on('data', (chunk) => {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
      })
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { method?: string }
          if (parsed.method === 'eth_chainId') {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }))
            return
          }
          res.writeHead(400).end()
        } catch {
          res.writeHead(400).end()
        }
      })
    })

    await expect(ethChainIdResponds(port, 1500)).resolves.toBe(true)
  })

  it('waitForAnvil observes delayed real server readiness', async () => {
    const reserve = await startServer((_req, res) => {
      res.writeHead(503).end()
    })
    const targetPort = reserve.port
    await new Promise<void>((resolve) => reserve.server.close(() => resolve()))
    servers.splice(servers.indexOf(reserve.server), 1)

    setTimeout(() => {
      const server = http.createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }))
      })
      server.listen(targetPort, '127.0.0.1', () => {
        servers.push(server)
      })
    }, 500)

    await expect(waitForAnvil(targetPort, 4000)).resolves.toBe(true)
  })

  it('rpcStubHealthy validates real /health payload', async () => {
    const { port } = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready: false }))
    })
    await expect(rpcStubHealthy(port)).resolves.toBe(true)
  })

  it('rpcStubReady prefers /readyz and rejects mid-boot /health', async () => {
    let ready = false
    const { port } = await startServer((req, res) => {
      if (req.url === '/readyz' || req.url === '/ready') {
        if (!ready) {
          res.writeHead(503, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, service: 'rpc-stub', ready: false }))
          return
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready: true }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready }))
    })

    await expect(rpcStubReady(port)).resolves.toBe(false)
    ready = true
    await expect(rpcStubReady(port)).resolves.toBe(true)
  })

  it('waitForRpcStubReady observes delayed /readyz', async () => {
    let ready = false
    const { port } = await startServer((req, res) => {
      if (req.url === '/readyz') {
        if (!ready) {
          res.writeHead(503, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, service: 'rpc-stub', ready: false }))
          return
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready: true }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready }))
    })

    setTimeout(() => {
      ready = true
    }, 400)

    await expect(waitForRpcStubReady(port, 3000, 100)).resolves.toBe(true)
  })

  it('bootstrapLocalRpcChainIfEnabled brings up mainnet and base when auto-start is enabled', async () => {
    const mainnetReady = await startServer((req, res) => {
      if (req.url === '/ready' || req.url === '/ready/') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, mode: 'mainnet' }))
        return
      }
      res.writeHead(404).end()
    })

    const baseReady = await startServer((req, res) => {
      if (req.url === '/ready' || req.url === '/ready/') {
        res.writeHead(200, { 'content-type': 'text/plain' })
        res.end('ok')
        return
      }
      res.writeHead(404).end()
    })

    const rpcStubHealth = await startServer((req, res) => {
      if (req.url === '/readyz' || req.url === '/ready' || req.url === '/health' || req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, service: 'rpc-stub', ready: true }))
        return
      }
      res.writeHead(404).end()
    })

    const prevAuto = process.env.AUTO_START_LOCAL_RPC_CHAIN
    const prevMainnet = process.env.ANVIL_MAINNET_PORT
    const prevBase = process.env.ANVIL_BASE_PORT
    const prevStub = process.env.RPC_STUB_PORT
    const prevE2eReady = process.env.ANVIL_E2E_READY_PORT
    const prevBaseReady = process.env.ANVIL_BASE_READY_PORT
    const prevSkipWallets = process.env.ANVIL_SKIP_PREPARE_TEST_WALLETS
    const prevSkipWarmup = process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP

    process.env.AUTO_START_LOCAL_RPC_CHAIN = 'true'
    process.env.ANVIL_SKIP_PREPARE_TEST_WALLETS = 'true'
    process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP = 'true'
    // RPC ports unused when /ready is already up (skip spawn); keep unique to avoid collisions.
    process.env.ANVIL_MAINNET_PORT = '39845'
    process.env.ANVIL_BASE_PORT = '39846'
    process.env.ANVIL_E2E_READY_PORT = String(mainnetReady.port)
    process.env.ANVIL_BASE_READY_PORT = String(baseReady.port)
    process.env.RPC_STUB_PORT = String(rpcStubHealth.port)

    try {
      await expect(bootstrapLocalRpcChainIfEnabled()).resolves.toBeUndefined()
    } finally {
      if (prevAuto === undefined) {
        delete process.env.AUTO_START_LOCAL_RPC_CHAIN
      } else {
        process.env.AUTO_START_LOCAL_RPC_CHAIN = prevAuto
      }
      if (prevMainnet === undefined) {
        delete process.env.ANVIL_MAINNET_PORT
      } else {
        process.env.ANVIL_MAINNET_PORT = prevMainnet
      }
      if (prevBase === undefined) {
        delete process.env.ANVIL_BASE_PORT
      } else {
        process.env.ANVIL_BASE_PORT = prevBase
      }
      if (prevStub === undefined) {
        delete process.env.RPC_STUB_PORT
      } else {
        process.env.RPC_STUB_PORT = prevStub
      }
      if (prevE2eReady === undefined) {
        delete process.env.ANVIL_E2E_READY_PORT
      } else {
        process.env.ANVIL_E2E_READY_PORT = prevE2eReady
      }
      if (prevBaseReady === undefined) {
        delete process.env.ANVIL_BASE_READY_PORT
      } else {
        process.env.ANVIL_BASE_READY_PORT = prevBaseReady
      }
      if (prevSkipWallets === undefined) {
        delete process.env.ANVIL_SKIP_PREPARE_TEST_WALLETS
      } else {
        process.env.ANVIL_SKIP_PREPARE_TEST_WALLETS = prevSkipWallets
      }
      if (prevSkipWarmup === undefined) {
        delete process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP
      } else {
        process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP = prevSkipWarmup
      }
    }
  }, 20_000)
})