/**
 * Ensure a mainnet fork (chainId 1) is listening before portfolio / on-chain balance tests.
 *
 * Default RPC: REACT_APP_LOCAL_ANVIL_RPC_1 or http://127.0.0.1:8545
 * When down: spawns `apps/web/scripts/run-anvil-fork.mjs mainnet --pinned` (same as Playwright globalSetup).
 *
 * Set AUTO_ANVIL=0 to disable auto-start (probe only).
 * @see packages/smart-order-router/scripts/run-integ-shards.mjs
 * @see apps/web/scripts/run-anvil-fork.mjs
 */
const { spawn, spawnSync } = require('node:child_process')
const net = require('node:net')
const path = require('node:path')

const UNISWAP_PKG_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(UNISWAP_PKG_ROOT, '../..')
const DEFAULT_RPC_URL = 'http://127.0.0.1:8545'
const ANVIL_START_TIMEOUT_MS = Math.min(
  600_000,
  Math.max(30_000, Number(process.env.ANVIL_READY_MS || 120_000)),
)

/** @type {import('node:child_process').ChildProcess | null} */
let spawnedChild = null
let spawnedByUs = false

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function defaultRpcUrl() {
  const fromEnv = (process.env.REACT_APP_LOCAL_ANVIL_RPC_1 || '').trim()
  return fromEnv || DEFAULT_RPC_URL
}

/**
 * @param {string} rpcUrl
 * @returns {Promise<boolean>}
 */
async function probeMainnetFork(rpcUrl) {
  // Prefer Node http(s) with keepAlive:false + Agent.destroy — undici `fetch` pools sockets and
  // ignores AbortSignal during TCP connect long enough to force-exit Jest workers.
  try {
    const url = new URL(rpcUrl)
    const isHttps = url.protocol === 'https:'
    const lib = isHttps ? require('node:https') : require('node:http')
    const agent = new lib.Agent({ keepAlive: false, maxSockets: 1 })
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] })

    const result = await new Promise((resolve) => {
      const req = lib.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(body),
          },
          agent,
          timeout: 5000,
        },
        (res) => {
          const chunks = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => {
            try {
              if (res.statusCode < 200 || res.statusCode >= 300) {
                resolve(false)
                return
              }
              const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
              resolve(parsed?.result === '0x1')
            } catch {
              resolve(false)
            }
          })
          res.on('error', () => resolve(false))
        },
      )
      req.on('timeout', () => {
        req.destroy()
        resolve(false)
      })
      req.on('error', () => resolve(false))
      req.write(body)
      req.end()
    })

    agent.destroy()
    return result
  } catch {
    return false
  }
}

/**
 * @param {string} host
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function portOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
  })
}

/**
 * @param {string} rpcUrl
 */
function parseRpcHostPort(rpcUrl) {
  const u = new URL(rpcUrl)
  return {
    host: u.hostname || '127.0.0.1',
    port: Number(u.port || 8545),
  }
}

function killSpawnedAnvil() {
  if (!spawnedByUs || !spawnedChild?.pid) {
    return
  }
  const pid = spawnedChild.pid
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', shell: true })
    } else {
      process.kill(pid, 'SIGTERM')
    }
  } catch {
    /* ignore */
  }
  spawnedChild = null
  spawnedByUs = false
}

/**
 * @param {{ rpcUrl?: string, autoStart?: boolean }} [options]
 * @returns {Promise<{ ready: boolean, rpcUrl: string, spawnedByUs: boolean, pid?: number }>}
 */
async function ensureAnvilMainnetFork(options = {}) {
  const autoStart = process.env.AUTO_ANVIL !== '0' && options.autoStart !== false
  const rpcUrl = (options.rpcUrl || defaultRpcUrl()).trim()

  if (await probeMainnetFork(rpcUrl)) {
    return { ready: true, rpcUrl, spawnedByUs: false }
  }

  if (!autoStart) {
    return { ready: false, rpcUrl, spawnedByUs: false }
  }

  const { host, port } = parseRpcHostPort(rpcUrl)

  if (await portOpen(host, port)) {
    const existingWaitMs = Math.min(
      120_000,
      Math.max(0, Number(process.env.ANVIL_EXISTING_WAIT_MS ?? 45_000)),
    )
    const deadline = Date.now() + existingWaitMs
    while (Date.now() < deadline) {
      if (await probeMainnetFork(rpcUrl)) {
         
        console.info(`[ensure-anvil-mainnet-fork] Reusing mainnet fork at ${rpcUrl}`)
        return { ready: true, rpcUrl, spawnedByUs: false }
      }
      await sleep(500)
    }
    throw new Error(
      `[ensure-anvil-mainnet-fork] ${host}:${port} is in use but eth_chainId is not 0x1. ` +
        'Stop the process on that port or set REACT_APP_LOCAL_ANVIL_RPC_1 to another URL.',
    )
  }

  const forkScript = path.join(REPO_ROOT, 'apps', 'web', 'scripts', 'run-anvil-fork.mjs')
   
  console.info(
    `[ensure-anvil-mainnet-fork] Starting mainnet fork via run-anvil-fork.mjs (timeout ${ANVIL_START_TIMEOUT_MS}ms)…`,
  )

  spawnedChild = spawn(process.execPath, [forkScript, 'mainnet', '--pinned'], {
    cwd: path.join(REPO_ROOT, 'apps', 'web'),
    stdio: 'inherit',
    detached: true,
    windowsHide: true,
    env: { ...process.env, UNISWAP_MONOREPO_ROOT: REPO_ROOT },
  })

  spawnedChild.on('error', (err) => {
     
    console.error('[ensure-anvil-mainnet-fork] spawn failed:', err.message)
  })

  spawnedChild.unref()
  spawnedByUs = true

  const deadline = Date.now() + ANVIL_START_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (spawnedChild.exitCode != null || spawnedChild.signalCode != null) {
      killSpawnedAnvil()
      throw new Error(
        `[ensure-anvil-mainnet-fork] run-anvil-fork.mjs exited (code=${spawnedChild.exitCode}, signal=${spawnedChild.signalCode}). ` +
          'Check Foundry anvil, ANVIL_FORK_URL / ETH_RPC_URL in .env.defaults.',
      )
    }
    if (await probeMainnetFork(rpcUrl)) {
       
      console.info(
        `[ensure-anvil-mainnet-fork] Mainnet fork ready at ${rpcUrl} (pid ${
          spawnedChild.pid ?? 'unknown'
        })`,
      )
      return { ready: true, rpcUrl, spawnedByUs: true, pid: spawnedChild.pid }
    }
    await sleep(400)
  }

  killSpawnedAnvil()
  throw new Error(
    `[ensure-anvil-mainnet-fork] Timed out after ${ANVIL_START_TIMEOUT_MS}ms waiting for mainnet fork at ${rpcUrl}`,
  )
}

async function teardownAnvilMainnetFork() {
  killSpawnedAnvil()
}

module.exports = {
  ensureAnvilMainnetFork,
  teardownAnvilMainnetFork,
  probeMainnetFork,
  defaultRpcUrl,
}
