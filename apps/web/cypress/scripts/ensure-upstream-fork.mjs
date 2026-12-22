/**
 * Start or reuse upstream mainnet fork Anvil (default :9545) via production `run-anvil-fork.mjs`.
 */
import net from 'node:net'
import { spawn } from 'node:child_process'
import { DEFAULT_UPSTREAM_RPC, loadForkEnvFromRepo } from './cypress-env.mjs'
import { repoRoot, runAnvilForkScript } from './cypress-paths.mjs'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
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

function isPortFree(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

function parseUpstreamPort(rpcUrl) {
  try {
    return Number(new URL(rpcUrl).port || 8545)
  } catch {
    return 9545
  }
}

/**
 * @param {string} [rpcUrl]
 * @returns {Promise<number | null>} pid when this harness started Anvil, else null when reusing
 */
export async function ensureUpstreamForkRpc(rpcUrl = process.env.CYPRESS_UPSTREAM_RPC_URL || DEFAULT_UPSTREAM_RPC) {
  loadForkEnvFromRepo()

  if (await probeRpc(rpcUrl)) {
    const existingBlock = await readBlockNumber(rpcUrl)
    if (existingBlock != null && existingBlock > 1_000_000) return null
    throw new Error(
      `Upstream RPC is alive but not forkable mainnet-like (block=${existingBlock ?? 'unknown'}): ${rpcUrl}`,
    )
  }

  const port = parseUpstreamPort(rpcUrl)
  const host = '127.0.0.1'
  if (!(await isPortFree(host, port))) {
    throw new Error(`Upstream RPC port ${port} is occupied but not responding: ${rpcUrl}`)
  }

  const child = spawn(
    process.execPath,
    [runAnvilForkScript, 'mainnet'],
    {
      env: {
        ...process.env,
        ANVIL_PORT: String(port),
        UNISWAP_MONOREPO_ROOT: repoRoot,
      },
      stdio: 'ignore',
      detached: true,
      shell: false,
      windowsHide: true,
    },
  )
  child.unref()

  for (let i = 0; i < 600; i++) {
    await sleep(500)
    if (await probeRpc(rpcUrl)) {
      const block = await readBlockNumber(rpcUrl)
      if (block != null && block > 1_000_000) return child.pid ?? null
    }
  }
  throw new Error(`Failed to start forked upstream Anvil at ${rpcUrl} via ${runAnvilForkScript}`)
}
