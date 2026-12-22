#!/usr/bin/env node
/**
 * Windows-friendly entry: finds bash (Git for Windows, PATH, or BASH_PATH)
 * and runs run-integ-shards.sh. If no bash, falls back to `yarn integ-test`.
 *
 * **Official Uniswap integ path (Hardhat mainnet forking):**
 *   `JSON_RPC_PROVIDER=<archive>` + `jest-environment-hardhat` + `hardhat.fork(FORK_BLOCK)`.
 *   Match CI: pin `HARDHAT_FORK_BLOCK_NUMBER` to the same block as
 *   `test/integ/.../alpha-router.integration.test.ts` (`FORK_BLOCK = 20444945`).
 *   Do **not** point Hardhat at a tip-pinned local Anvil (it cannot rewind to FORK_BLOCK and
 *   causes native ACCESS_VIOLATION / exit 139 on Windows).
 *
 * **Hardhat ↔ production Infura eth_call gas (do not lower BATCH_PARAMS for Hardhat):**
 *   hardhat.config.js: `hardfork: 'cancun'`, `blockGasLimit: 150_000_000` (SOR README).
 *   Integ: `installSorIntegHardhatForkGasLimit()` so fork activates 150M (empty mine).
 *   Osaka default hardfork enables EIP-7825 16M tx gas cap → ProviderGasError on quotes.
 *
 * Optional **AUTO_ANVIL** (default **off**): only for tooling that needs a local chain; never
 * overwrite `JSON_RPC_PROVIDER` with Anvil when an archive URL is available.
 * Anvil alternate ports start at **ANVIL_FREE_PORT_MIN** (default 8547) so Anvil does not bind
 * 8546 (reserved by jest-environment-hardhat when JEST_WORKER_ID=1).
 *
 * Configure `packages/smart-order-router/.env` (see `.env.example`); `.env.local` overrides.
 * Also loads monorepo `.env.defaults` → `.env` → `.env.local` for HTTP(S)_PROXY + archive RPCs.
 *
 * Fail-fast: if a fork URL is required but all candidates fail `eth_chainId`, do **not** burn
 * ANVIL_MAX_PORT_TRIES × ANVIL_EXISTING_WAIT_MS (that previously looked like a multi-hour hang).
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadPackageEnv } from './load-package-env.mjs'

const require = createRequire(import.meta.url)
const { loadRepoEnvLayered } = require('../../../scripts/load-repo-env-layered.cjs')

/** Must match `FORK_BLOCK` in alpha-router.integration.test.ts */
const INTEG_HARDHAT_FORK_BLOCK_DEFAULT = '20444945'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')

// Repo layers first (proxy + archive RPC), then package `.env` overrides SOR-specific knobs.
loadRepoEnvLayered(ROOT_DIR)
loadPackageEnv(ROOT_DIR)
installOutboundProxyDispatcher()

const SH = path.join(ROOT_DIR, 'scripts', 'run-integ-shards.sh')

/**
 * jest-environment-hardhat binds `8545 + JEST_WORKER_ID` (runInBand → worker 1 → **8546**).
 * AUTO_ANVIL must not take 8546 or shards fail with EADDRINUSE on the Hardhat WebSocket server.
 * @see packages/smart-order-router/node_modules/jest-environment-hardhat/dist/internal/setup.js
 */
const _anvilMin = Number(process.env.ANVIL_FREE_PORT_MIN)
const ANVIL_FREE_PORT_MIN =
  Number.isFinite(_anvilMin) && _anvilMin >= 8547 && _anvilMin <= 8590 ? _anvilMin : 8547

/** How many times AUTO_ANVIL may respawn on a new port after **port conflict** (not fork-URL failure). */
const _anvilMaxTries = Number(process.env.ANVIL_MAX_PORT_TRIES)
const ANVIL_MAX_PORT_TRIES =
  Number.isFinite(_anvilMaxTries) && _anvilMaxTries >= 1 && _anvilMaxTries <= 100
    ? Math.floor(_anvilMaxTries)
    : Math.min(100, 8590 - ANVIL_FREE_PORT_MIN + 1)

/**
 * Default **off** — Uniswap official integ uses Hardhat + archive `JSON_RPC_PROVIDER`, not Anvil.
 * Set AUTO_ANVIL=1 only when you explicitly need a local Anvil (never as Hardhat's fork URL).
 */
const AUTO_ANVIL = process.env.AUTO_ANVIL === '1'

let anvilPid = null
/** @type {import('node:fs').WriteStream | null} */
let anvilLogStream = null

function installOutboundProxyDispatcher() {
  const proxyUrl =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  if (!proxyUrl) return null
  // Forge/anvil (reqwest) need these env names; normalize for child processes.
  if (!process.env.HTTP_PROXY) process.env.HTTP_PROXY = proxyUrl
  if (!process.env.HTTPS_PROXY) process.env.HTTPS_PROXY = proxyUrl
  try {
    const { ProxyAgent, setGlobalDispatcher } = require('undici')
    setGlobalDispatcher(new ProxyAgent(proxyUrl))
    return proxyUrl
  } catch {
    return proxyUrl
  }
}

function maskRpcUrl(url) {
  return String(url)
    .replace(/\/v[23]\/[^/?#]+/gi, '/v*/***')
    .replace(/quiknode\.pro\/[^/?#]+/gi, 'quiknode.pro/***')
    .replace(/llamarpc\.com\/?/gi, 'llamarpc.com')
}

function collectForkUrlCandidates() {
  const infuraKey = String(process.env.INFURA_KEY || process.env.REACT_APP_INFURA_KEY || '').trim()
  const urls = [
    process.env.JSON_RPC_PROVIDER,
    process.env.ANVIL_FORK_URL,
    process.env.FORK_URL,
    process.env.ETH_RPC_URL,
    process.env.MAINNET_RPC_URL,
    process.env.RPC_URL_1,
    process.env.REACT_APP_RPC_URL_1,
    process.env.REACT_APP_MAINNET_RPC_URL,
    process.env.REACT_APP_INFURA_URL,
    process.env.GRAPH_NODE_MAINNET_RPC_URL,
    process.env.GRAPH_NODE_MAINNET_RPC_FALLBACK,
    process.env.REACT_APP_ALCHEMY_ETHEREUM_RPC,
    infuraKey ? `https://mainnet.infura.io/v3/${infuraKey}` : '',
  ]
  const seen = new Set()
  const out = []
  for (const raw of urls) {
    const u = String(raw || '').trim()
    if (!u || seen.has(u)) continue
    // Local Anvil is not a fork upstream / Hardhat archive.
    if (/^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/i.test(u)) continue
    seen.add(u)
    out.push(u)
  }
  return out
}

/** @returns {Promise<boolean>} */
async function probeRpc(rpcUrl) {
  const { fetch: undiciFetch } = require('undici')
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      })
      const r = await undiciFetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(15000),
      })
      if (!r.ok) {
        if (attempt < 3) await sleep(400 * attempt)
        continue
      }
      const j = await r.json()
      if (j && j.result) return true
    } catch {
      /* retry */
    }
    if (attempt < 3) await sleep(400 * attempt)
  }
  return false
}

/**
 * Pick first fork upstream that answers eth_chainId (skip dead public RPCs like flaky llamarpc).
 * @returns {Promise<string | null>}
 */
async function resolveWorkingForkUrl() {
  const candidates = collectForkUrlCandidates()
  if (candidates.length === 0) return null
  for (const url of candidates) {
    process.stderr.write(`[run-integ-shards] probing fork upstream ${maskRpcUrl(url)}…\n`)
    if (await probeRpc(url)) {
      process.stderr.write(`[run-integ-shards] fork upstream OK: ${maskRpcUrl(url)}\n`)
      return url
    }
    process.stderr.write(`[run-integ-shards] fork upstream unreachable: ${maskRpcUrl(url)}\n`)
  }
  return null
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
  if (anvilLogStream) {
    try {
      anvilLogStream.end()
    } catch {
      /* ignore */
    }
    anvilLogStream = null
  }
  if (anvilPid == null) return
  try {
    process.kill(anvilPid, 'SIGINT')
  } catch {
    try {
      process.kill(anvilPid, 'SIGTERM')
    } catch {
      /* ignore */
    }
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

function homedir() {
  return process.env.USERPROFILE || process.env.HOME || ''
}

/**
 * Foundry hardcodes fork RPC disk cache under `~/.foundry/cache/rpc` (FOUNDRY_DIR does **not**
 * relocate it — see Foundry config overview). Anvil layout: `…/<block>/storage.json`.
 */
function resolveFoundryRpcBlockDir(chain, blockNum) {
  return path.join(homedir(), '.foundry', 'cache', 'rpc', chain, String(blockNum))
}

function resolveFoundryRpcStorageJson(chain, blockNum) {
  return path.join(resolveFoundryRpcBlockDir(chain, blockNum), 'storage.json')
}

/**
 * Ensure anvil can open `…/<block>/storage.json` (directory layout).
 * If a forge **file** cache occupies `<block>`, leave it — use a different pin (tip−lag).
 * @returns {'ready' | 'created' | 'forge-file-conflict'}
 */
function ensureAnvilRpcBlockDir(chain, blockNum) {
  const blockDir = resolveFoundryRpcBlockDir(chain, blockNum)
  const parent = path.dirname(blockDir)
  fs.mkdirSync(parent, { recursive: true })
  if (fs.existsSync(blockDir)) {
    const st = fs.lstatSync(blockDir)
    if (st.isFile()) {
      return 'forge-file-conflict'
    }
    return 'ready'
  }
  fs.mkdirSync(blockDir, { recursive: true })
  return 'created'
}

/** @returns {Promise<string | null>} decimal tip block */
async function fetchEthBlockNumber(rpcUrl) {
  const { fetch: undiciFetch } = require('undici')
  let lastErr = ''
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await undiciFetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
        signal: AbortSignal.timeout(20000),
      })
      const j = await r.json()
      if (j?.result) return String(Number.parseInt(j.result, 16))
      lastErr = j?.error?.message || `http ${r.status} no result`
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e)
    }
    if (attempt < 3) await sleep(400 * attempt)
  }
  if (lastErr) {
    console.error(`[run-integ-shards] eth_blockNumber failed after retries: ${lastErr}`)
  }
  return null
}

/**
 * Pin fork block so disk cache can hit. Tip-following forks always cold-WARN (new block each time).
 * Order: ANVIL_FORK_BLOCK_NUMBER → tip − ANVIL_FORK_BLOCK_LAG (default 64).
 */
async function resolveForkBlockNumber(forkUrl) {
  const explicit = String(process.env.ANVIL_FORK_BLOCK_NUMBER || '').trim()
  if (/^\d+$/.test(explicit)) return explicit

  const tip = await fetchEthBlockNumber(forkUrl)
  if (!tip) return null
  const lagRaw = Number.parseInt(process.env.ANVIL_FORK_BLOCK_LAG || '64', 10)
  const lag = Number.isFinite(lagRaw) && lagRaw >= 0 ? lagRaw : 64
  const tipN = Number.parseInt(tip, 10)
  const pin = Math.max(0, tipN - lag)
  return String(pin)
}

/**
 * Start forked anvil once. Cold open uses quiet RUST_LOG so Foundry's one-shot
 * `Failed to read cache` WARN is not emitted on the long-lived process.
 * (Re-spawning after a prewarm kill is unreliable on Windows: SIGTERM/taskkill skip Rust Drop,
 * so storage.json often never appears and the second boot WARNs again.)
 *
 * @returns {Promise<{ ok: boolean, child?: import('node:child_process').ChildProcess | null }>}
 */
async function startForkAnvilProcess({
  anvilBin,
  host,
  port,
  forkUrl,
  blockNum,
  anvilLogPath,
}) {
  const storagePath = resolveFoundryRpcStorageJson('mainnet', blockNum)
  const warm = fs.existsSync(storagePath)
  if (warm) {
    console.error(`[run-integ-shards] warm storage.json present: ${storagePath}`)
  } else {
    console.error(
      `[run-integ-shards] cold fork cache at block ${blockNum} — starting anvil once (quiet RUST_LOG until ready)`,
    )
  }
  const args = [
    '--host',
    host,
    '--port',
    String(port),
    '--fork-url',
    forkUrl,
    '--fork-block-number',
    String(blockNum),
  ]
  const logStream = fs.createWriteStream(anvilLogPath, { flags: 'a' })
  logStream.write(`\n--- ${new Date().toISOString()} anvil ${args.join(' ')} ---\n`)
  const child = spawn(anvilBin, args, {
    detached: false,
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      // Quiet only while cold: hides Foundry's expected missing-storage WARN on first open.
      // After ready we keep this process (no second open). Warm starts use normal warn.
      RUST_LOG: warm
        ? process.env.ANVIL_RUST_LOG || process.env.RUST_LOG || 'warn'
        : process.env.ANVIL_RUST_LOG || 'error',
    },
  })
  child.stdout?.on('data', (b) => logStream.write(b))
  child.stderr?.on('data', (b) => logStream.write(b))
  anvilLogStream = logStream

  const rpcUrl = `http://${host}:${port}`
  const readyMs = Math.min(
    600000,
    Math.max(5000, Number(process.env.ANVIL_READY_MS || 300000)),
  )
  const deadline = Date.now() + readyMs
  let ready = false
  let exitedCode = /** @type {number | null} */ (null)
  child.on('exit', (code) => {
    exitedCode = code === null ? -1 : code
  })
  while (Date.now() < deadline) {
    await sleep(500)
    if (exitedCode !== null) break
    if (await probeRpc(rpcUrl)) {
      ready = true
      break
    }
  }
  if (!ready) {
    try {
      child.kill('SIGINT')
    } catch {
      /* ignore */
    }
    console.error(
      `[run-integ-shards] AUTO_ANVIL: anvil not ready within ${readyMs}ms (exit=${exitedCode}). See ${anvilLogPath}`,
    )
    return { ok: false, child: null }
  }
  if (child.pid) anvilPid = child.pid
  console.error(
    `[run-integ-shards] Started Anvil (pid=${anvilPid}) at ${rpcUrl} @ block ${blockNum} (log: ${anvilLogPath})`,
  )
  return { ok: true, child }
}

function isLocalRpcUrl(u) {
  const h = (u.hostname || '').toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0'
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
 * @param {{ depth?: number, forkUrl?: string | null, forkProbeDone?: boolean }} [opts]
 * @returns {Promise<boolean>} true if RPC is usable (already up or Anvil started)
 */
async function ensureLocalRpc(rpcUrl, opts = {}) {
  const depth = opts.depth ?? 0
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

  // Probe fork upstream once; never retry 44 ports when the upstream itself is dead.
  let forkUrl = opts.forkUrl
  let forkProbeDone = opts.forkProbeDone === true
  if (!forkProbeDone) {
    forkUrl = await resolveWorkingForkUrl()
    forkProbeDone = true
    if (collectForkUrlCandidates().length > 0 && !forkUrl) {
      console.error(
        '[run-integ-shards] AUTO_ANVIL: all fork upstream candidates failed eth_chainId. ' +
          'Fix ANVIL_FORK_URL / ETH_RPC_URL / MAINNET_RPC_URL (and HTTP_PROXY if needed). ' +
          'Not retrying alternate local ports.',
      )
      return false
    }
  }

  /** Wait for JSON-RPC on this port (e.g. Anvil still booting). Only on first attempt. */
  const existingWaitMs =
    depth === 0
      ? Math.min(120000, Math.max(0, Number(process.env.ANVIL_EXISTING_WAIT_MS ?? 45000)))
      : 0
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
    console.error(
      '[run-integ-shards] AUTO_ANVIL: `anvil` not found in PATH (install Foundry or set AUTO_ANVIL=0).',
    )
    return false
  }

  const host = u.hostname || '127.0.0.1'
  const port = u.port || '8545'

  const logDir = path.join(ROOT_DIR, '.tmp')
  fs.mkdirSync(logDir, { recursive: true })
  const anvilLogPath = path.join(logDir, 'anvil-auto.log')

  let forkBlock = null
  if (forkUrl) {
    forkBlock = await resolveForkBlockNumber(forkUrl)
    if (!forkBlock) {
      console.error(
        '[run-integ-shards] AUTO_ANVIL: could not resolve fork block (set ANVIL_FORK_BLOCK_NUMBER or fix upstream eth_blockNumber).',
      )
      return false
    }
    // Avoid forge file-shaped cache at the same block number (rare for tip−lag pins).
    let layout = ensureAnvilRpcBlockDir('mainnet', forkBlock)
    if (layout === 'forge-file-conflict') {
      const tip = await fetchEthBlockNumber(forkUrl)
      const alt = tip && tip !== forkBlock ? tip : String(Number(forkBlock) - 1)
      console.error(
        `[run-integ-shards] block ${forkBlock} is a forge file cache; using ${alt} for anvil dir layout`,
      )
      forkBlock = alt
      layout = ensureAnvilRpcBlockDir('mainnet', forkBlock)
      if (layout === 'forge-file-conflict') {
        console.error(
          `[run-integ-shards] AUTO_ANVIL: cannot create anvil cache dir at conflicting forge file path for block ${forkBlock}`,
        )
        return false
      }
    }
    // Pass block only via anvil CLI — do NOT set ANVIL_FORK_BLOCK_NUMBER in env
    // (hardhat.config.js would pick it up via getPinnedMainnetBlock and fight FORK_BLOCK).

    const started = await startForkAnvilProcess({
      anvilBin,
      host,
      port,
      forkUrl,
      blockNum: forkBlock,
      anvilLogPath,
    })
    if (started.ok) return true

    // Port conflict → try next free port once (not 44× on upstream failure).
    if (process.env.ANVIL_AUTO_ALT_PORT !== '0') {
      const portStillBusy = !(await isPortFree(host, Number(port)))
      if (portStillBusy) {
        const p0 = Number(port)
        const next = p0 + 1 <= 8590 ? p0 + 1 : ANVIL_FREE_PORT_MIN
        const from = Math.max(next, ANVIL_FREE_PORT_MIN)
        const alt = await findFreeLocalPort(host, from, 8590)
        if (alt != null) {
          effectiveUrl = `http://${host}:${alt}`
          process.env.RPC_URL = effectiveUrl
          console.error(
            `[run-integ-shards] Anvil failed on busy port ${port}; retrying on ${alt} (RPC_URL updated)`,
          )
          return ensureLocalRpc(effectiveUrl, { depth: depth + 1, forkUrl, forkProbeDone: true })
        }
      }
    }
    return false
  }

  console.error(
    '[run-integ-shards] AUTO_ANVIL: starting plain Anvil (chainId 31337). Most integration shards expect other chains → SKIPPED_CHAIN_MISMATCH. For mainnet shards set ANVIL_FORK_URL or ETH_RPC_URL / MAINNET_RPC_URL, or set RPC_URL to a running mainnet fork.',
  )
  anvilLogStream = fs.createWriteStream(anvilLogPath, { flags: 'a' })
  const plainArgs = ['--host', host, '--port', port]
  anvilLogStream.write(`\n--- ${new Date().toISOString()} anvil ${plainArgs.join(' ')} ---\n`)
  let anvilExitCode = /** @type {number | null} */ (null)
  const child = spawn(anvilBin, plainArgs, {
    detached: false,
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      RUST_LOG: process.env.ANVIL_RUST_LOG || process.env.RUST_LOG || 'warn',
    },
  })
  child.stdout?.on('data', (buf) => {
    anvilLogStream?.write(buf)
  })
  child.stderr?.on('data', (buf) => {
    anvilLogStream?.write(buf)
  })
  child.on('exit', (code) => {
    anvilExitCode = code === null ? -1 : code
  })
  if (child.pid) anvilPid = child.pid

  const readyMs = Math.min(600000, Math.max(5000, Number(process.env.ANVIL_READY_MS || 30000)))
  const maxIters = Math.ceil(readyMs / 250)
  for (let i = 0; i < maxIters; i++) {
    await sleep(250)
    if (anvilExitCode !== null && anvilExitCode !== 0) {
      killAnvil()
      console.error(
        `[run-integ-shards] AUTO_ANVIL: anvil exited with code ${anvilExitCode} (port ${port}). See ${anvilLogPath}`,
      )
      return false
    }
    if (await probeRpc(effectiveUrl)) {
      console.error(
        `[run-integ-shards] Started Anvil (pid=${anvilPid}) at ${effectiveUrl} (log: ${anvilLogPath})`,
      )
      return true
    }
  }

  killAnvil()
  console.error(
    `[run-integ-shards] AUTO_ANVIL: no response on ${effectiveUrl} within ${readyMs}ms. See ${anvilLogPath}`,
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

async function prepareHardhatIntegEnv() {
  const archive = await resolveWorkingForkUrl()
  if (archive) {
    process.env.JSON_RPC_PROVIDER = archive
    // Healthcheck / chainId detection: use archive (chainId 1), not local Anvil tip-fork.
    const rpcIsLocal = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/i.test(
      String(process.env.RPC_URL || ''),
    )
    if (!process.env.RPC_URL || rpcIsLocal) {
      process.env.RPC_URL = archive
    }
    console.error(`[run-integ-shards] Hardhat archive JSON_RPC_PROVIDER=${maskRpcUrl(archive)}`)
  } else {
    console.error(
      '[run-integ-shards] No reachable archive RPC for JSON_RPC_PROVIDER. ' +
        'Set MAINNET_RPC_URL / ETH_RPC_URL / JSON_RPC_PROVIDER (Uniswap official integ requirement).',
    )
  }

  const pinned =
    String(process.env.HARDHAT_FORK_BLOCK_NUMBER || process.env.SOR_INTEG_FORK_BLOCK || '').trim() ||
    INTEG_HARDHAT_FORK_BLOCK_DEFAULT
  process.env.HARDHAT_FORK_BLOCK_NUMBER = pinned
  // Ensure tip-pinned Anvil env cannot override Hardhat's fork block via getPinnedMainnetBlock().
  delete process.env.ANVIL_FORK_BLOCK_NUMBER
  delete process.env.SOR_MAINNET_FORK_BLOCK
  console.error(
    `[run-integ-shards] HARDHAT_FORK_BLOCK_NUMBER=${pinned} (must match integ FORK_BLOCK)`,
  )
  return archive
}

async function main() {
  process.on('SIGINT', () => exitWithCleanup(130))
  process.on('SIGTERM', () => exitWithCleanup(143))

  const archive = await prepareHardhatIntegEnv()
  if (!archive && process.env.INTEG_SHARDS_REQUIRE_RPC === '1') {
    console.error('[run-integ-shards] Archive RPC required but unavailable')
    exitWithCleanup(1)
  }

  // Optional local Anvil only when explicitly enabled — never used as Hardhat fork URL above.
  if (AUTO_ANVIL) {
    const localUrl = process.env.ANVIL_RPC_URL || 'http://127.0.0.1:8545'
    const rpcOk = await ensureLocalRpc(localUrl)
    if (!rpcOk) {
      console.error(
        `[run-integ-shards] AUTO_ANVIL=1 but failed to start local RPC at ${localUrl} (continuing with archive Hardhat path)`,
      )
    }
  } else if (!archive) {
    const rpcUrl = process.env.RPC_URL || 'http://127.0.0.1:8545'
    const rpcOk = await probeRpc(rpcUrl)
    if (!rpcOk) {
      const msg = `Failed to detect chainId from RPC_URL=${rpcUrl}`
      if (process.env.INTEG_SHARDS_REQUIRE_RPC === '1') {
        console.error(`[run-integ-shards] ${msg}`)
        exitWithCleanup(1)
      }
      console.error(
        `[run-integ-shards] ${msg} — skipping integ shards (exit 3). Set MAINNET_RPC_URL / JSON_RPC_PROVIDER, or AUTO_ANVIL=1.`,
      )
      exitWithCleanup(3)
    }
  }

  // Re-assert Hardhat pins after any AUTO_ANVIL side effects.
  if (archive) {
    process.env.JSON_RPC_PROVIDER = archive
    process.env.RPC_URL = archive
  }
  process.env.HARDHAT_FORK_BLOCK_NUMBER =
    String(process.env.HARDHAT_FORK_BLOCK_NUMBER || '').trim() || INTEG_HARDHAT_FORK_BLOCK_DEFAULT
  delete process.env.ANVIL_FORK_BLOCK_NUMBER
  delete process.env.SOR_MAINNET_FORK_BLOCK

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
