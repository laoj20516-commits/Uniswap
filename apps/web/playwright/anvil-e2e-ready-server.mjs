/**
 * Anvil prepare readiness — signals fork boot work completed for **mainnet and base**:
 * wallets funded (+ mainnet Permit2/bytecode when chainId=1) → fork-state conformance → GET /ready.
 * Do not use TCP :8545/:8546 alone; Anvil binds before prepare and may exit if prepare fails.
 *
 * Ports (loopback):
 * - mainnet / Playwright E2E: 18545 (`ANVIL_E2E_READY_PORT` override)
 * - base (local bootstrap): 18546 (`ANVIL_BASE_READY_PORT` override)
 *
 * Listen is awaited and stale Node listeners on the ready port are freed so nodemon / dual-fork
 * restarts do not crash with unhandled `EADDRINUSE` on 18545/18546.
 *
 * When `checkForkState` is enabled (production default after prepare), GET /ready returns JSON and
 * re-probes local Anvil archive/call capability with **chain-native** ERC-20 addresses so mid-run
 * pruned forks fail readiness instead of returning a stale plaintext "ok".
 */
import { execSync } from 'node:child_process'
import http from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { probeAnvilReadyFast } from '../scripts/forkArchiveStateProbe.mjs'

const DEFAULT_ANVIL_E2E_READY_PORT = 18_545
const DEFAULT_ANVIL_BASE_READY_PORT = 18_546
const DEFAULT_ANVIL_RPC = 'http://127.0.0.1:8545'

/**
 * @param {'mainnet' | 'base'} [mode='mainnet']
 * @returns {number}
 */
export function resolveAnvilReadyPort(mode = 'mainnet') {
  if (mode === 'base') {
    const raw = process.env.ANVIL_BASE_READY_PORT?.trim()
    if (raw) {
      const n = Number.parseInt(raw, 10)
      if (Number.isFinite(n) && n > 0 && n <= 65535) {
        return n
      }
    }
    return DEFAULT_ANVIL_BASE_READY_PORT
  }
  return resolveAnvilE2eReadyPort()
}

/** @returns {number} */
export function resolveAnvilE2eReadyPort() {
  const raw = process.env.ANVIL_E2E_READY_PORT?.trim()
  if (raw) {
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0 && n <= 65535) {
      return n
    }
  }
  return DEFAULT_ANVIL_E2E_READY_PORT
}

/**
 * @param {'mainnet' | 'base'} [mode='mainnet']
 * @returns {string}
 */
export function resolveAnvilReadyUrl(mode = 'mainnet') {
  return `http://127.0.0.1:${resolveAnvilReadyPort(mode)}/ready`
}

/** @returns {string} */
export function resolveAnvilE2eReadyUrl() {
  return resolveAnvilReadyUrl('mainnet')
}

/**
 * @param {number} port
 * @returns {number[]}
 */
function listListeningPids(port) {
  if (process.platform === 'win32') {
    try {
      const out = execSync(`netstat -ano | findstr ":${port}"`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      const pids = new Set()
      for (const line of out.split(/\r?\n/)) {
        if (!line.includes('LISTENING')) {
          continue
        }
        const parts = line.trim().split(/\s+/)
        const pid = Number(parts[parts.length - 1])
        if (Number.isFinite(pid) && pid > 0) {
          pids.add(pid)
        }
      }
      return [...pids]
    } catch {
      return []
    }
  }
  try {
    const out = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t 2>/dev/null || true`, {
      encoding: 'utf8',
      shell: '/bin/sh',
    })
    return out
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  } catch {
    return []
  }
}

/**
 * @param {number} pid
 * @returns {boolean}
 */
function isNodeProcess(pid) {
  if (process.platform === 'win32') {
    try {
      const out = execSync(`tasklist /FI "PID eq ${pid}" /NH`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      return /node\.exe/i.test(out)
    } catch {
      return false
    }
  }
  try {
    const out = execSync(`ps -p ${pid} -o comm= 2>/dev/null || true`, {
      encoding: 'utf8',
      shell: '/bin/sh',
    })
    return /node/i.test(out)
  } catch {
    return false
  }
}

/**
 * @param {number} pid
 */
function killPid(pid) {
  if (process.platform === 'win32') {
    execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' })
    return
  }
  execSync(`kill -9 ${pid}`, { stdio: 'ignore' })
}

/**
 * Free stale Node listeners on the ready port (nodemon dual-fork restarts).
 * @param {number} port
 */
async function freeStaleNodeOnReadyPort(port) {
  const excludePid = process.pid
  for (let round = 0; round < 3; round += 1) {
    const pids = listListeningPids(port).filter((pid) => pid !== excludePid)
    if (pids.length === 0) {
      return
    }
    for (const pid of pids) {
      if (!isNodeProcess(pid)) {
        continue
      }
      try {
        killPid(pid)
      } catch {
        /* already gone */
      }
    }
    await sleep(150)
  }
}

/**
 * @param {import('node:http').Server} server
 * @param {number} port
 * @returns {Promise<void>}
 */
function listenReady(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening)
      reject(err)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '127.0.0.1')
  })
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {Record<string, unknown>} body
 */
function writeJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

/**
 * @param {'mainnet' | 'base'} [mode='mainnet']
 * @param {{
 *   anvilRpcUrl?: string
 *   checkForkState?: boolean
 *   probeForkState?: (rpcUrl: string) => Promise<{ ok: boolean; reason?: string; details?: Record<string, unknown> }>
 * }} [options]
 * @returns {Promise<{ server: import('node:http').Server; close: () => void; port: number }>}
 */
export async function startAnvilReadyServer(mode = 'mainnet', options = {}) {
  const port = resolveAnvilReadyPort(mode)
  await freeStaleNodeOnReadyPort(port)

  const anvilRpcUrl = (options.anvilRpcUrl ?? process.env.REACT_APP_LOCAL_ANVIL_RPC_1 ?? DEFAULT_ANVIL_RPC).replace(
    /\/$/,
    '',
  )
  const checkForkState = options.checkForkState === true
  // Boot already proved archive capability before publishing /ready. Keep a warm cache so
  // setupProxy `/__dev/e2e-ready` (≤3s Anvil upstream budget) never blocks on a long re-probe.
  /** @type {{ ok: boolean; reason?: string; details?: Record<string, unknown>; checkedAt: number }} */
  let cachedConformance = {
    ok: options.bootConformance ? options.bootConformance.ok !== false : false,
    reason: options.bootConformance?.reason,
    details: options.bootConformance?.details ?? {},
    // Only skip the first probe when boot explicitly seeded a known-good result.
    checkedAt: options.bootConformance ? Date.now() : 0,
  }
  const probeForkState =
    options.probeForkState ?? ((rpcUrl) => probeAnvilReadyFast(rpcUrl, { timeoutMs: 2_000, mode }))

  const server = http.createServer((req, res) => {
    if (req.url === '/ready' || req.url === '/ready/') {
      void (async () => {
        if (!checkForkState) {
          // Prewarm / skipPrepare only — production prepare path always enables checkForkState.
          res.writeHead(200, { 'content-type': 'text/plain' })
          res.end('ok')
          return
        }
        const ageMs = Date.now() - cachedConformance.checkedAt
        if (cachedConformance.ok && ageMs < 15_000) {
          writeJson(res, 200, {
            ok: true,
            mode,
            anvilRpcUrl,
            forkStateConformance: { ok: true, details: cachedConformance.details ?? {} },
            cached: true,
            cacheAgeMs: ageMs,
          })
          return
        }
        const conformance = await probeForkState(anvilRpcUrl)
        cachedConformance = {
          ok: conformance.ok,
          reason: conformance.reason,
          details: conformance.details ?? {},
          checkedAt: Date.now(),
        }
        if (!conformance.ok) {
          writeJson(res, 503, {
            ok: false,
            mode,
            anvilRpcUrl,
            forkStateConformance: conformance,
          })
          return
        }
        writeJson(res, 200, {
          ok: true,
          mode,
          anvilRpcUrl,
          forkStateConformance: { ok: true, details: conformance.details ?? {} },
        })
      })().catch((err) => {
        writeJson(res, 503, {
          ok: false,
          mode,
          anvilRpcUrl,
          forkStateConformance: {
            ok: false,
            reason: 'ready_handler_error',
            details: { message: err instanceof Error ? err.message : String(err) },
          },
        })
      })
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
  })

  try {
    await listenReady(server, port)
  } catch (err) {
    if (err && /** @type {NodeJS.ErrnoException} */ (err).code === 'EADDRINUSE') {
      await freeStaleNodeOnReadyPort(port)
      await listenReady(server, port)
    } else {
      throw err
    }
  }

  return {
    server,
    port,
    close: () => {
      try {
        server.close()
      } catch {
        /* already closed */
      }
    },
  }
}

/** @deprecated Prefer startAnvilReadyServer('mainnet') — kept for Playwright import stability. */
export async function startAnvilE2eReadyServer() {
  return startAnvilReadyServer('mainnet')
}
