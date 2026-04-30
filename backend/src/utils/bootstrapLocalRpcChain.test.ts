import { afterEach, describe, expect, it } from '@jest/globals'
import http from 'node:http'
import {
  bootstrapLocalRpcChainIfEnabled,
  ethChainIdResponds,
  parsePort,
  rpcStubHealthy,
  waitForAnvil,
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

  it('ethChainIdResponds returns true for real json-rpc style response', async () => {
    const { port } = await startServer(async (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405).end()
        return
      }
      let body = ''
      for await (const chunk of req) {
        body += String(chunk)
      }
      const parsed = JSON.parse(body) as { method?: string }
      if (parsed.method === 'eth_chainId') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }))
        return
      }
      res.writeHead(400).end()
    })

    await expect(ethChainIdResponds(port, 1500)).resolves.toBe(true)
  })

  it('waitForAnvil observes delayed real server readiness', async () => {
    // Reserve a stable port by probing once; then close and reopen after delay on same port.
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
      res.end(JSON.stringify({ ok: true, service: 'rpc-stub' }))
    })
    await expect(rpcStubHealthy(port)).resolves.toBe(true)
  })

  it('bootstrapLocalRpcChainIfEnabled checks mainnet then base ports when auto-start is enabled', async () => {
    const chainCheckOrder: string[] = []

    const mainnet = await startServer(async (req, res) => {
      if (req.method === 'POST' && req.url === '/') {
        chainCheckOrder.push('mainnet')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }))
        return
      }
      res.writeHead(404).end()
    })

    const base = await startServer(async (req, res) => {
      if (req.method === 'POST' && req.url === '/') {
        chainCheckOrder.push('base')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x2105' }))
        return
      }
      res.writeHead(404).end()
    })

    const rpcStubHealth = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'rpc-stub' }))
    })

    const prevAuto = process.env.AUTO_START_LOCAL_RPC_CHAIN
    const prevMainnet = process.env.ANVIL_MAINNET_PORT
    const prevBase = process.env.ANVIL_BASE_PORT
    const prevStub = process.env.RPC_STUB_PORT

    process.env.AUTO_START_LOCAL_RPC_CHAIN = 'true'
    process.env.ANVIL_MAINNET_PORT = String(mainnet.port)
    process.env.ANVIL_BASE_PORT = String(base.port)
    process.env.RPC_STUB_PORT = String(rpcStubHealth.port)

    try {
      await bootstrapLocalRpcChainIfEnabled()
      expect(chainCheckOrder.length).toBeGreaterThanOrEqual(2)
      expect(chainCheckOrder[0]).toBe('mainnet')
      expect(chainCheckOrder[1]).toBe('base')
    } finally {
      if (prevAuto === undefined) {delete process.env.AUTO_START_LOCAL_RPC_CHAIN} else {process.env.AUTO_START_LOCAL_RPC_CHAIN = prevAuto}
      if (prevMainnet === undefined) {delete process.env.ANVIL_MAINNET_PORT} else {process.env.ANVIL_MAINNET_PORT = prevMainnet}
      if (prevBase === undefined) {delete process.env.ANVIL_BASE_PORT} else {process.env.ANVIL_BASE_PORT = prevBase}
      if (prevStub === undefined) {delete process.env.RPC_STUB_PORT} else {process.env.RPC_STUB_PORT = prevStub}
    }
  })
})

