#!/usr/bin/env node
import net from 'node:net'
import { spawn } from 'node:child_process'

const DEFAULT_UPSTREAM_RPC = 'http://127.0.0.1:9545'
const CYPRESS_HARDHAT_PORT = 8545

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isPortFree(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

async function probeRpc(rpcUrl) {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    })
    if (!res.ok) return false
    const body = await res.json()
    return Boolean(body?.result)
  } catch {
    return false
  }
}

async function readBlockNumber(rpcUrl) {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
    })
    if (!res.ok) return null
    const body = await res.json()
    if (!body?.result) return null
    return Number.parseInt(body.result, 16)
  } catch {
    return null
  }
}

function resolveForkSourceUrl(upstreamUrl) {
  const candidates = [
    process.env.ANVIL_FORK_URL,
    process.env.CYPRESS_FORK_RPC_URL,
    process.env.MAINNET_RPC_URL,
    process.env.ETH_RPC_URL,
  ].filter(Boolean)

  for (const raw of candidates) {
    try {
      const u = new URL(raw)
      if (u.toString() !== upstreamUrl) return raw
    } catch {
      // ignore invalid URL candidate
    }
  }
  return null
}

async function ensureUpstreamRpc(rpcUrl) {
  if (await probeRpc(rpcUrl)) {
    const existingBlock = await readBlockNumber(rpcUrl)
    if (existingBlock != null && existingBlock > 1_000_000) return null
    throw new Error(
      `Upstream RPC is alive but not forkable mainnet-like (block=${existingBlock ?? 'unknown'}): ${rpcUrl}`,
    )
  }

  const u = new URL(rpcUrl)
  const host = u.hostname || '127.0.0.1'
  const port = Number(u.port || 8545)
  if (!(await isPortFree(host, port))) {
    throw new Error(`Upstream RPC port is occupied but not responding: ${rpcUrl}`)
  }

  const forkSource = resolveForkSourceUrl(rpcUrl)
  if (!forkSource) {
    throw new Error(
      `Missing fork source RPC. Set ANVIL_FORK_URL (or CYPRESS_FORK_RPC_URL) so upstream ${rpcUrl} can be started as a real mainnet fork.`,
    )
  }

  const anvil = spawn(
    'anvil',
    ['--host', host, '--port', String(port), '--chain-id', '1', '--fork-url', forkSource],
    {
      stdio: 'ignore',
      detached: true,
    },
  )
  anvil.unref()

  for (let i = 0; i < 600; i++) {
    await sleep(500)
    if (await probeRpc(rpcUrl)) {
      const block = await readBlockNumber(rpcUrl)
      if (block != null && block > 1_000_000) return anvil.pid ?? null
    }
  }
  throw new Error(`Failed to start forked upstream Anvil at ${rpcUrl}`)
}

async function main() {
  const args = process.argv.slice(2)
  const rpcUrl = process.env.CYPRESS_UPSTREAM_RPC_URL || DEFAULT_UPSTREAM_RPC

  const hardhatPortFree = await isPortFree('127.0.0.1', CYPRESS_HARDHAT_PORT)
  if (!hardhatPortFree) {
    throw new Error(
      `Port ${CYPRESS_HARDHAT_PORT} is already in use. Stop stale node/anvil process, then retry.`,
    )
  }

  const autoStartedPid = await ensureUpstreamRpc(rpcUrl)
  if (autoStartedPid) {
    process.stderr.write(`[cypress-mini-portfolio] started upstream anvil pid=${autoStartedPid} at ${rpcUrl}\n`)
  } else {
    process.stderr.write(`[cypress-mini-portfolio] reusing upstream rpc: ${rpcUrl}\n`)
  }

  const env = {
    ...process.env,
    ETH_RPC_URL: rpcUrl,
    MAINNET_RPC_URL: rpcUrl,
  }

  const child = spawn('node', ['scripts/run-cypress.mjs', 'run', ...args], {
    stdio: 'inherit',
    shell: true,
    env,
  })

  child.on('exit', (code) => process.exit(code ?? 1))
}

main().catch((err) => {
  process.stderr.write(`[cypress-mini-portfolio] ${err.message}\n`)
  process.exit(1)
})
