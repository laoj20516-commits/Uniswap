#!/usr/bin/env node
/**
 * Windows-friendly entry: finds bash (Git for Windows, PATH, or BASH_PATH)
 * and runs run-integ-shards.sh. If no bash, falls back to `yarn integ-test`.
 *
 * Default RPC is RPC_URL or http://127.0.0.1:8545.
 *
 * **Chain / shards:** `run-integ-shards.sh` skips a shard when its expected chainId ≠ the
 * node’s chainId (`SKIPPED_CHAIN_MISMATCH`). Plain Anvil (no fork) uses chainId **31337**, so
 * mainnet-oriented shards are skipped. To actually run those shards locally, use a **mainnet
 * fork** (chainId 1), e.g. set one of:
 *   - ANVIL_FORK_URL — passed to `anvil --fork-url ...`
 *   - ETH_RPC_URL or MAINNET_RPC_URL — same if ANVIL_FORK_URL is unset
 * Optional: ANVIL_FORK_BLOCK_NUMBER → `--fork-block-number`
 * Or point RPC_URL at an already-running fork / remote RPC for the target chain.
 *
 * If nothing answers RPC_URL, **AUTO_ANVIL** (default on) may spawn Anvil (see ANVIL_PATH).
 * Alternate ports start at **ANVIL_FREE_PORT_MIN** (default 8547) so Anvil does not bind 8546
 * (reserved by jest-environment-hardhat when JEST_WORKER_ID=1).
 * Set AUTO_ANVIL=0 to disable. INTEG_SHARDS_REQUIRE_RPC=1 → exit 1 instead of skip (exit 3).
 *
 * Configure `packages/smart-order-router/.env` (see `.env.example`); `.env.local` overrides.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadPackageEnv } from './load-package-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
loadPackageEnv(ROOT_DIR)

const SH = path.join(ROOT_DIR, 'scripts', 'run-integ-shards.sh')

/**
 * jest-environment-hardhat binds `8545 + JEST_WORKER_ID` (runInBand → worker 1 → **8546**).
 * AUTO_ANVIL must not take 8546 or shards fail with EADDRINUSE on the Hardhat WebSocket server.
 * @see packages/smart-order-router/node_modules/jest-environment-hardhat/dist/internal/setup.js
 */
const _anvilMin = Number(process.env.ANVIL_FREE_PORT_MIN)
const ANVIL_FREE_PORT_MIN =
  Number.isFinite(_anvilMin) && _anvilMin >= 8547 && _anvilMin <= 8590 ? _anvilMin : 8547

/** How many times AUTO_ANVIL may respawn on a new port after Anvil exits (covers 8547–8590). */
const _anvilMaxTries = Number(process.env.ANVIL_MAX_PORT_TRIES)
const ANVIL_MAX_PORT_TRIES =
  Number.isFinite(_anvilMaxTries) && _anvilMaxTries >= 1 && _anvilMaxTries <= 100
    ? Math.floor(_anvilMaxTries)
    : Math.min(100, 8590 - ANVIL_FREE_PORT_MIN + 1)

/** Default: auto-start Anvil when local RPC is down (set AUTO_ANVIL=0 to disable). */
const AUTO_ANVIL = process.env.AUTO_ANVIL !== '0'

let anvilPid = null

function resolveForkUrl() {
  const a = process.env.ANVIL_FORK_URL
  const b = process.env.ETH_RPC_URL
  const c = process.env.MAINNET_RPC_URL
  return (a || b || c || '').trim() || null
}

function isLocalRpcUrl(u) {
  const h = (u.hostname || '').toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0'
}

/** @returns {Promise<boolean>} */
async function probeRpc(rpcUrl) {
  try {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_chainId',
      params: [],
    })
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 5000)
    const r = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: ctrl.signal,
    })
    clearTimeout(t)
    if (!r.ok) return false
    const j = await r.json()
    return !!(j && j.result)
  } catch {
    return false
  }
}

function findAnvil() {
  if (process.env.ANVIL_PATH && fs.existsSync(process.env.ANVIL_PATH)) {
    return process.env.ANVIL_PATH
  }
  const home = process.env.USERPROFILE || process.env.HOME
  if (home) {
    const foundryBin =
      process.platform === 'win32'
        ? path.join(home, '.foundry', 'bin', 'anvil.exe')
        : path.join(home, '.foundry', 'bin', 'anvil')
    if (fs.existsSync(foundryBin)) return foundryBin
  }
  const which = process.platform === 'win32' ? 'where' : 'which'
  const w = spawnSync(which, ['anvil'], {
    encoding: 'utf8',
    shell: true,
  })
  if (w.status === 0 && w.stdout) {
    const first = w.stdout.trim().split(/\r?\n/)[0]
    if (first && fs.existsSync(first)) return first
  }
  return null
}

function killAnvil() {
  if (anvilPid == null) return
  try {
    process.kill(anvilPid, 'SIGTERM')
  } catch {
    /* ignore */
  }
  anvilPid = null
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

/** True if we can bind TCP (port not in use by another process). */
function isPortFree(host, portNum) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.listen({ port: portNum, host, exclusive: true }, () => {
      srv.close(() => resolve(true))
    })
  })
}

async function findFreeLocalPort(host, from, to) {
  for (let p = from; p <= to; p++) {
    if (await isPortFree(host, p)) return p
  }
  return null
}

/** When default port is busy: wait for JSON-RPC, or pick ANVIL_FREE_PORT_MIN–8590 (unless ANVIL_AUTO_ALT_PORT=0). */
async function resolveLocalRpcUrl(initialUrl) {
  let u
  try {
    u = new URL(initialUrl)
  } catch {
    return { url: initialUrl, u: null }
  }
  const host = u.hostname || '127.0.0.1'
  let portNum = Number(u.port || 8545)
  let url = initialUrl

  if (await isPortFree(host, portNum)) {
    return { url, u: new URL(url) }
  }

  console.error(
    `[run-integ-shards] Port ${portNum} is in use; probing for JSON-RPC (existing Anvil?)…`,
  )
  for (let i = 0; i < 60; i++) {
    await sleep(500)
    if (await probeRpc(url)) {
      console.error(`[run-integ-shards] Reusing existing RPC at ${url}`)
      return { url, u: new URL(url), reuse: true }
    }
  }

  if (process.env.ANVIL_AUTO_ALT_PORT === '0') {
    console.error(
      `[run-integ-shards] Port ${portNum} still busy with no JSON-RPC. Free it or set RPC_URL to a free port.`,
    )
    return { url, u: null }
  }

  const alt = await findFreeLocalPort(host, ANVIL_FREE_PORT_MIN, 8590)
  if (alt == null) {
    console.error(
      `[run-integ-shards] No free port in ${ANVIL_FREE_PORT_MIN}–8590. Stop the process using 8545 or set RPC_URL.`,
    )
    return { url, u: null }
  }
  url = `http://${host}:${alt}`
  process.env.RPC_URL = url
  console.error(`[run-integ-shards] Switched to free port ${alt} (RPC_URL=${url})`)
  return { url, u: new URL(url) }
}

/**
 * @param {string} rpcUrl
 * @param {number} [depth] respawn counter when Anvil exits and we try the next free port
 * @returns {Promise<boolean>} true if RPC is usable (already up or Anvil started)
 */
async function ensureLocalRpc(rpcUrl, depth = 0) {
  if (depth >= ANVIL_MAX_PORT_TRIES) {
    console.error(
      `[run-integ-shards] AUTO_ANVIL: gave up after ${ANVIL_MAX_PORT_TRIES} port attempt(s) (set ANVIL_MAX_PORT_TRIES or free a port).`,
    )
    return false
  }
  if (await probeRpc(rpcUrl)) return true

  if (!AUTO_ANVIL) return false

  let u
  try {
    u = new URL(rpcUrl)
  } catch {
    return false
  }

  if (!isLocalRpcUrl(u)) {
    console.error(
      '[run-integ-shards] RPC unreachable and host is not localhost; not starting Anvil. Set RPC_URL to a live node.',
    )
    return false
  }

  const forkUrl = resolveForkUrl()
  /** Wait for JSON-RPC on this port (e.g. Anvil still booting from a previous run). */
  const existingWaitMs = Math.min(
    120000,
    Math.max(0, Number(process.env.ANVIL_EXISTING_WAIT_MS ?? 45000)),
  )
  if (forkUrl && existingWaitMs > 0) {
    const t0 = Date.now()
    while (Date.now() - t0 < existingWaitMs) {
      await sleep(500)
      if (await probeRpc(rpcUrl)) {
        console.error('[run-integ-shards] Using RPC on ' + rpcUrl + ' (already up after wait)')
        return true
      }
    }
  }

  const resolved = await resolveLocalRpcUrl(rpcUrl)
  if (resolved.reuse === true) return true
  if (!resolved.u) return false

  let effectiveUrl = resolved.url
  u = resolved.u

  const anvilBin = findAnvil()
  if (!anvilBin) {
    console.error('[run-integ-shards] AUTO_ANVIL: `anvil` not found in PATH (install Foundry or set AUTO_ANVIL=0).')
    return false
  }

  const host = u.hostname || '127.0.0.1'
  const port = u.port || '8545'

  const anvilArgs = ['--host', host, '--port', port]
  if (forkUrl) {
    anvilArgs.push('--fork-url', forkUrl)
    const bn = process.env.ANVIL_FORK_BLOCK_NUMBER
    if (bn) {
      anvilArgs.push('--fork-block-number', bn)
    }
    console.error(
      `[run-integ-shards] AUTO_ANVIL: starting fork from ${forkUrl.split('?')[0]} (first boot can take several minutes)`,
    )
  } else {
    console.error(
      '[run-integ-shards] AUTO_ANVIL: starting plain Anvil (chainId 31337). Most integration shards expect other chains → SKIPPED_CHAIN_MISMATCH. For mainnet shards set ANVIL_FORK_URL or ETH_RPC_URL / MAINNET_RPC_URL, or set RPC_URL to a running mainnet fork.',
    )
  }

  let anvilExitCode = /** @type {number | null} */ (null)
  const child = spawn(anvilBin, anvilArgs, {
    detached: true,
    stdio: 'ignore',
    cwd: ROOT_DIR,
  })
  child.on('exit', (code) => {
    anvilExitCode = code === null ? -1 : code
  })
  child.on('error', (err) => {
    console.error('[run-integ-shards] AUTO_ANVIL: failed to spawn anvil:', err.message)
  })
  child.unref()
  if (child.pid) anvilPid = child.pid

  /** Fork sync from remote can be slow; plain Anvil is fast. */
  const defaultReadyMs = forkUrl ? 300000 : 30000
  const readyMs = Math.min(
    600000,
    Math.max(5000, Number(process.env.ANVIL_READY_MS || defaultReadyMs)),
  )
  const intervalMs = forkUrl ? 500 : 250
  const maxIters = Math.ceil(readyMs / intervalMs)

  for (let i = 0; i < maxIters; i++) {
    await sleep(intervalMs)
    if (anvilExitCode !== null && anvilExitCode !== 0) {
      killAnvil()
      if (process.env.ANVIL_AUTO_ALT_PORT !== '0') {
        const p0 = Number(port)
        const next = p0 + 1 <= 8590 ? p0 + 1 : ANVIL_FREE_PORT_MIN
        const from = Math.max(next, ANVIL_FREE_PORT_MIN)
        const alt = await findFreeLocalPort(host, from, 8590)
        if (alt != null) {
          effectiveUrl = `http://${host}:${alt}`
          process.env.RPC_URL = effectiveUrl
          console.error(
            `[run-integ-shards] Anvil failed on port ${port}; retrying on ${alt} (RPC_URL updated)`,
          )
          return ensureLocalRpc(effectiveUrl, depth + 1)
        }
      }
      console.error(
        `[run-integ-shards] AUTO_ANVIL: anvil exited with code ${anvilExitCode} (port ${port} in use or invalid --fork-url?). Free the port or change RPC_URL.`,
      )
      return false
    }
    if (await probeRpc(effectiveUrl)) {
      console.error(`[run-integ-shards] Started Anvil (pid=${anvilPid}) at ${effectiveUrl}`)
      return true
    }
  }

  killAnvil()
  console.error(
    `[run-integ-shards] AUTO_ANVIL: no response on ${effectiveUrl} within ${readyMs}ms. Set ANVIL_READY_MS or free port ${port}.`,
  )
  return false
}

function findBash() {
  if (process.env.BASH_PATH) {
    const p = process.env.BASH_PATH
    if (fs.existsSync(p)) return p
  }
  const gitBash = [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  ]
  for (const p of gitBash) {
    if (fs.existsSync(p)) return p
  }
  const which = process.platform === 'win32' ? 'where' : 'which'
  const w = spawnSync(which, ['bash'], {
    encoding: 'utf8',
    shell: true,
  })
  if (w.status === 0 && w.stdout) {
    const first = w.stdout.trim().split(/\r?\n/)[0]
    if (first && fs.existsSync(first)) return first
  }
  return null
}

function exitWithCleanup(code) {
  killAnvil()
  process.exit(code)
}

async function main() {
  process.on('SIGINT', () => exitWithCleanup(130))
  process.on('SIGTERM', () => exitWithCleanup(143))

  const rpcUrl = process.env.RPC_URL || 'http://127.0.0.1:8545'
  const rpcOk = await ensureLocalRpc(rpcUrl)

  if (!rpcOk) {
    const lastRpc = process.env.RPC_URL || rpcUrl
    const msg = `Failed to detect chainId from RPC_URL=${lastRpc}`
    if (process.env.INTEG_SHARDS_REQUIRE_RPC === '1') {
      console.error(`[run-integ-shards] ${msg}`)
      exitWithCleanup(1)
    }
    console.error(
      `[run-integ-shards] ${msg} — skipping integ shards (exit 3). Set INTEG_SHARDS_REQUIRE_RPC=1 to fail, start Anvil (default AUTO_ANVIL) or set RPC_URL.`,
    )
    exitWithCleanup(3)
  }

  const bash = findBash()
  if (bash) {
    const r = spawnSync(bash, [SH], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      env: process.env,
    })
    exitWithCleanup(r.status === null ? 1 : r.status)
  }

  console.error(
    '[run-integ-shards] No bash found (install Git for Windows or set BASH_PATH). Falling back to yarn integ-test.',
  )
  const r2 = spawnSync('yarn', ['integ-test'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  })
  exitWithCleanup(r2.status === null ? 1 : r2.status)
}

main().catch((e) => {
  console.error(e)
  exitWithCleanup(1)
})
