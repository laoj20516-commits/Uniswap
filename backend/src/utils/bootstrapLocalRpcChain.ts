/**
 * 可选：在完整后端（index.ts）启动时顺带拉起本地 Anvil 分叉 + 轻量 `rpcStubServer`（仅 POST /api/rpc）。
 *
 * - 由 `AUTO_START_LOCAL_RPC_CHAIN=1` 或 `true` 开启（见根目录 `.env.defaults`）。
 * - **幂等**：若对应链的 prepare `/ready` 已 OK，则不再起 Anvil；若 stub `/readyz` 已 OK 则不再起 stub。
 * - **启动顺序（生产实践）**：mainnet+base Anvil 并行 → 各链 `run-anvil-fork` 完成 prepare 后挂 `/ready` →
 *   bootstrap **只认 `/ready`**（与 Playwright / setupProxy `probeAnvilE2eReady` 一致：生产路径 JSON `{ ok: true }`；
 *   兼容 prewarm/skipPrepare 的 plaintext `ok`；
 *   禁止仅 eth_chainId）→ rpc-stub `/readyz`。任一环节失败则 **fail-closed**（禁止 public-RPC 降级）。
 * - 子进程在 `setupGracefulShutdown` 中随主进程退出而 **SIGINT + 等待刷盘**（Foundry `storage.json`），超时再强杀。
 *
 * 仍可直接使用：`yarn workspace backend dev:rpc-stub:anvil` 与 `node apps/web/scripts/run-anvil-fork.mjs mainnet --pinned` 手工启动（与本模块二选一即可）。
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getRepoRootDir } from './runtimePaths.js'
import { getLogger } from './logger.js'

const log = getLogger()

const LOOPBACK_HOST = '127.0.0.1'

/** Align with Anvil wait budget; Windows yarn/tsx cold start must fit production-local UX. */
const DEFAULT_RPC_STUB_READY_TIMEOUT_MS = 90_000
const DEFAULT_RPC_STUB_PROBE_INTERVAL_MS = 250
/** Mainnet prepare (wallets + bytecode + snapshot) routinely exceeds 90s on cold archive fork. */
const DEFAULT_ANVIL_READY_TIMEOUT_MS = 180_000

const DEFAULT_ANVIL_MAINNET_READY_PORT = 18_545
const DEFAULT_ANVIL_BASE_READY_PORT = 18_546

/**
 * 环回 HTTP 探测：用 node:http 直连 localhost，避免 Jest 并行负载下 global fetch/undici 偶发超时。
 * 与 Anvil / rpc-stub 实际监听方式一致（POST JSON-RPC 或 GET /health|/readyz）。
 */
function probeLoopbackHttp(options: {
  port: number
  timeoutMs: number
  method: 'GET' | 'POST'
  path: string
  body?: string
  validate: (statusCode: number, json: unknown, rawBody: string) => boolean
}): Promise<boolean> {
  const { port, timeoutMs, method, path: reqPath, body, validate } = options
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: boolean): void => {
      if (settled) {
        return
      }
      settled = true
      resolve(value)
    }

    const req = http.request(
      {
        hostname: LOOPBACK_HOST,
        port,
        method,
        path: reqPath,
        headers:
          method === 'POST' && body != null
            ? {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(body),
              }
            : undefined,
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          clearTimeout(timer)
          const statusCode = res.statusCode ?? 0
          try {
            const json = data.length > 0 && data.trim().startsWith('{') ? JSON.parse(data) : null
            finish(validate(statusCode, json, data))
          } catch {
            finish(validate(statusCode, null, data))
          }
        })
      },
    )

    const timer = setTimeout(() => {
      req.destroy()
      finish(false)
    }, timeoutMs)

    req.on('error', () => {
      clearTimeout(timer)
      finish(false)
    })

    if (body != null) {
      req.write(body)
    }
    req.end()
  })
}

let anvilChild: ChildProcess | null = null
let anvilBaseChild: ChildProcess | null = null
let rpcStubChild: ChildProcess | null = null

export function parsePort(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function parseTimeoutMs(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** Ready HTTP port published by `run-anvil-fork.mjs` after prepare (Playwright + local bootstrap). */
export function resolveAnvilPrepareReadyPort(chain: 'mainnet' | 'base'): number {
  if (chain === 'base') {
    return parsePort(process.env.ANVIL_BASE_READY_PORT, DEFAULT_ANVIL_BASE_READY_PORT)
  }
  return parsePort(process.env.ANVIL_E2E_READY_PORT, DEFAULT_ANVIL_MAINNET_READY_PORT)
}

export async function ethChainIdResponds(anvilPort: number, timeoutMs: number): Promise<boolean> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] })
  return probeLoopbackHttp({
    port: anvilPort,
    timeoutMs,
    method: 'POST',
    path: '/',
    body,
    validate: (statusCode, json) => {
      if (statusCode !== 200) {
        return false
      }
      const result = (json as { result?: string } | null)?.result
      return typeof result === 'string' && result.startsWith('0x')
    },
  })
}

/**
 * Same acceptance rules as setupProxy `probeAnvilE2eReady`:
 * - HTTP 200 + JSON with `ok !== false` (mainnet+base prepare + `checkForkState`)
 * - HTTP 200 + plaintext `ok` (prewarm / `skipPrepare` only)
 * - Reject HTTP 503 / JSON `{ ok: false }` (fork-state conformance failure)
 */
export function isAnvilPrepareReadyHttpResponse(
  statusCode: number,
  json: unknown,
  _rawBody: string,
): boolean {
  if (statusCode !== 200) {
    return false
  }
  if (json && typeof json === 'object' && (json as { ok?: boolean }).ok === false) {
    return false
  }
  return true
}

/** True when `run-anvil-fork` has finished prepare and exposed GET /ready. */
export async function anvilPrepareReady(readyPort: number, timeoutMs = 2000): Promise<boolean> {
  return probeLoopbackHttp({
    port: readyPort,
    timeoutMs,
    method: 'GET',
    path: '/ready',
    validate: isAnvilPrepareReadyHttpResponse,
  })
}

function throwAnvilPrepareNotReady(options: {
  chain: 'mainnet' | 'base'
  anvilPort: number
  readyPort: number
  outcome: 'timeout' | 'exited'
  readyTimeoutMs: number
}): never {
  const { chain, anvilPort, readyPort, outcome, readyTimeoutMs } = options
  const detail =
    outcome === 'exited'
      ? 'supervisor exited before prepare /ready'
      : `prepare /ready not accepted within ${readyTimeoutMs}ms`
  throw new Error(
    `[bootstrap-local-rpc] Anvil ${chain} ${detail} (rpc=:${anvilPort} ready=:${readyPort}). ` +
      'Refusing public-RPC fallback. Fix fork/disk/Foundry, or unset AUTO_START_LOCAL_RPC_CHAIN. ' +
      'Official lifecycle: run-anvil-fork → prepare → conformance → GET /ready (JSON `{ ok: true }`).',
  )
}

export async function waitForAnvil(anvilPort: number, maxWaitMs: number): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs
  while (Date.now() < deadline) {
    if (await ethChainIdResponds(anvilPort, 2500)) {
      return true
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  return ethChainIdResponds(anvilPort, 3000)
}

/**
 * Wait until prepare `/ready` is up, or the Anvil supervisor child exits (fail fast).
 * Matches Playwright: never treat TCP/`eth_chainId` alone as fork-ready.
 */
export async function waitForAnvilPrepareReady(options: {
  readyPort: number
  maxWaitMs: number
  child?: ChildProcess | null
  chain: 'mainnet' | 'base'
}): Promise<'ready' | 'timeout' | 'exited'> {
  const { readyPort, maxWaitMs, child, chain } = options
  const deadline = Date.now() + maxWaitMs

  let exitCode: number | null | undefined
  let exitSignal: NodeJS.Signals | null | undefined
  let exited = false
  const onExit = (code: number | null, signal: NodeJS.Signals | null): void => {
    exited = true
    exitCode = code
    exitSignal = signal
  }
  child?.once('exit', onExit)

  try {
    while (Date.now() < deadline) {
      if (exited) {
        log.warn('[bootstrap-local-rpc] Anvil supervisor exited before prepare /ready', {
          chain,
          code: exitCode,
          signal: exitSignal,
          readyPort,
        })
        return 'exited'
      }
      if (await anvilPrepareReady(readyPort, 1500)) {
        return 'ready'
      }
      await new Promise((r) => setTimeout(r, 400))
    }
    if (exited) {
      return 'exited'
    }
    return 'timeout'
  } finally {
    child?.off('exit', onExit)
  }
}

async function ensureAnvilChainUp(options: {
  repoRoot: string
  anvilScript: string
  chain: 'mainnet' | 'base'
  port: number
  childRef: 'mainnet' | 'base'
  readyTimeoutMs: number
}): Promise<void> {
  const { repoRoot, anvilScript, chain, port, childRef, readyTimeoutMs } = options
  const readyPort = resolveAnvilPrepareReadyPort(chain)

  if (await anvilPrepareReady(readyPort, 2000)) {
    log.info('[bootstrap-local-rpc] Anvil prepare /ready already up; skip spawn', {
      chain,
      anvilPort: port,
      readyPort,
    })
    return
  }

  const alreadyRpc = await ethChainIdResponds(port, 2000)
  if (alreadyRpc) {
    // Leftover Anvil may still be preparing via run-anvil-fork — wait for official /ready only.
    // Do not in-process prepare + skip /ready (that was a public-RPC-adjacent degrade path).
    log.info('[bootstrap-local-rpc] Anvil RPC up; waiting for prepare /ready (run-anvil-fork lifecycle)', {
      chain,
      anvilPort: port,
      readyPort,
      readyTimeoutMs,
    })
    const waitOutcome = await waitForAnvilPrepareReady({
      readyPort,
      maxWaitMs: readyTimeoutMs,
      chain,
    })
    if (waitOutcome === 'ready') {
      log.info(`[bootstrap-local-rpc] Anvil is ready: chain=${chain}`, {
        chain,
        anvilPort: port,
        readyPort,
      })
      return
    }
    throwAnvilPrepareNotReady({
      chain,
      anvilPort: port,
      readyPort,
      outcome: waitOutcome === 'exited' ? 'exited' : 'timeout',
      readyTimeoutMs,
    })
  }

  log.info(`[bootstrap-local-rpc] Starting Anvil (${chain}, run-anvil-fork.mjs ${chain} --pinned)…`, {
    anvilPort: port,
    readyPort,
    readyTimeoutMs,
  })
  const env = {
    ...process.env,
    UNISWAP_MONOREPO_ROOT: repoRoot,
    ANVIL_PORT: String(port),
    // anvil (reqwest) often fails TLS via HTTP_PROXY on Windows/Clash; match `.env.defaults` / Playwright.
    ANVIL_SKIP_FILE_ENV_PROXY: process.env.ANVIL_SKIP_FILE_ENV_PROXY ?? '1',
    // Bootstrap already refreshed pins once (single writer). Children must not RMW the same JSON.
    ANVIL_AUTO_REFRESH_PINNED_LOCAL: 'false',
    ...(chain === 'mainnet'
      ? { ANVIL_E2E_READY_PORT: String(readyPort) }
      : { ANVIL_BASE_READY_PORT: String(readyPort) }),
  }
  const child = spawn(process.execPath, [anvilScript, chain, '--pinned'], {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
    shell: false,
  })
  if (childRef === 'mainnet') {
    anvilChild = child
  } else {
    anvilBaseChild = child
  }
  child.on('error', (err) => {
    log.warn('[bootstrap-local-rpc] Anvil spawn error (install Foundry / set ANVIL_PATH)', {
      chain,
      message: err.message,
    })
  })
  child.on('exit', (code, signal) => {
    if (childRef === 'mainnet' && anvilChild === child) {
      anvilChild = null
    } else if (childRef === 'base' && anvilBaseChild === child) {
      anvilBaseChild = null
    }
    log.warn(`[bootstrap-local-rpc] Anvil exited (${chain})`, { chain, code, signal, anvilPort: port })
  })

  const outcome = await waitForAnvilPrepareReady({
    readyPort,
    maxWaitMs: readyTimeoutMs,
    child,
    chain,
  })
  if (outcome === 'ready') {
    log.info(`[bootstrap-local-rpc] Anvil is ready: chain=${chain}`, {
      chain,
      anvilPort: port,
      readyPort,
    })
    // Bytecode + wallets are owned by run-anvil-fork prepare before /ready — do not re-seed (race).
    return
  }
  throwAnvilPrepareNotReady({
    chain,
    anvilPort: port,
    readyPort,
    outcome: outcome === 'exited' ? 'exited' : 'timeout',
    readyTimeoutMs,
  })
}

/** Liveness: process accepts connections (`GET /health`). */
export async function rpcStubHealthy(stubPort: number): Promise<boolean> {
  return probeLoopbackHttp({
    port: stubPort,
    timeoutMs: 2000,
    method: 'GET',
    path: '/health',
    validate: (statusCode, json) => {
      if (statusCode !== 200) {
        return false
      }
      const j = json as { ok?: boolean; service?: string } | null
      return j?.ok === true && (j?.service === 'rpc-stub' || j?.service === undefined)
    },
  })
}

/**
 * Full readiness: `GET /readyz` (preferred) or `/health` with `ready: true`.
 * Ensures POST /api/rpc is mounted — required for production-local complete RPC service.
 */
export async function rpcStubReady(stubPort: number): Promise<boolean> {
  const readyz = await probeLoopbackHttp({
    port: stubPort,
    timeoutMs: 2000,
    method: 'GET',
    path: '/readyz',
    validate: (statusCode, json) => {
      if (statusCode !== 200) {
        return false
      }
      const j = json as { ok?: boolean; service?: string; ready?: boolean } | null
      return j?.ok === true && (j?.service === 'rpc-stub' || j?.service === undefined) && j?.ready !== false
    },
  })
  if (readyz) {
    return true
  }

  // Compat: older stubs or mid-boot health that already advertises ready.
  return probeLoopbackHttp({
    port: stubPort,
    timeoutMs: 2000,
    method: 'GET',
    path: '/health',
    validate: (statusCode, json) => {
      if (statusCode !== 200) {
        return false
      }
      const j = json as { ok?: boolean; service?: string; ready?: boolean } | null
      if (!(j?.ok === true && (j?.service === 'rpc-stub' || j?.service === undefined))) {
        return false
      }
      // Legacy health without `ready` field: treat as ready (pre-liveness-split stubs).
      return j?.ready === true || j?.ready === undefined
    },
  })
}

export async function waitForRpcStubReady(
  stubPort: number,
  maxWaitMs: number,
  probeIntervalMs = DEFAULT_RPC_STUB_PROBE_INTERVAL_MS,
): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs
  while (Date.now() < deadline) {
    if (await rpcStubReady(stubPort)) {
      return true
    }
    await new Promise((r) => setTimeout(r, probeIntervalMs))
  }
  return rpcStubReady(stubPort)
}

function resolveBackendDir(repoRoot: string): string {
  const a = path.join(repoRoot, 'backend')
  if (existsSync(path.join(a, 'package.json'))) {
    return a
  }
  return a
}

function resolveRunAnvilScript(repoRoot: string): string {
  return path.join(repoRoot, 'apps', 'web', 'scripts', 'run-anvil-fork.mjs')
}

/** Resolve `tsx` CLI the same way `yarn workspace backend dev:rpc-stub` does — without `yarn exec` shell lag. */
export function resolveTsxCli(fromDir: string): string | null {
  const candidates = [
    path.join(fromDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(fromDir, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(getRepoRootDir(), 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

/** Windows ESM `import()` requires file:// URLs, not bare `D:\...` paths. */
export function resolvePrepareAnvilTestWalletsModuleUrl(repoRoot: string): string {
  return pathToFileURL(
    path.join(repoRoot, 'apps', 'web', 'scripts', 'runPrepareAnvilTestWallets.mjs'),
  ).href
}

function resolveRefreshPinnedBlocksLocalScript(repoRoot: string): string {
  return path.join(repoRoot, 'apps', 'web', 'scripts', 'refreshPinnedBlocksLocal.mjs')
}

/** Single-writer pin refresh via official CLI (avoids dynamic `import()` across packages). */
function runRefreshPinnedBlocksLocalBeforeAnvil(repoRoot: string): void {
  const script = resolveRefreshPinnedBlocksLocalScript(repoRoot)
  if (!existsSync(script)) {
    throw new Error(`[bootstrap-local-rpc] refreshPinnedBlocksLocal.mjs not found at ${script}`)
  }
  const result = spawnSync(
    process.execPath,
    [script, '--chains=mainnet,base', '--require-all-chains', '--deadline-ms=45000'],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        UNISWAP_MONOREPO_ROOT: repoRoot,
      },
      stdio: 'inherit',
    },
  )
  if (result.status !== 0) {
    throw new Error(
      `[bootstrap-local-rpc] pinned-blocks refresh failed before Anvil spawn (exit ${
        result.status ?? 'unknown'
      })`,
    )
  }
}

/**
 * 若 `AUTO_START_LOCAL_RPC_CHAIN` 为真，则启动 Anvil（mainnet+base 分叉）与 `rpcStubServer`。
 * 必须完成 Anvil `/ready` + stub `/readyz`；失败抛错（禁止 public-RPC 降级）。
 */
export async function bootstrapLocalRpcChainIfEnabled(): Promise<void> {
  const enabled =
    process.env.AUTO_START_LOCAL_RPC_CHAIN === '1' || process.env.AUTO_START_LOCAL_RPC_CHAIN === 'true'
  if (!enabled) {
    return
  }

  const repoRoot = getRepoRootDir()
  const defaultMainnetPort = parsePort(process.env.ANVIL_PORT, 8545)
  const anvilMainnetPort = parsePort(process.env.ANVIL_MAINNET_PORT, defaultMainnetPort)
  const anvilBasePort = parsePort(process.env.ANVIL_BASE_PORT, 8546)
  const stubPort = parsePort(process.env.RPC_STUB_PORT, 4001)
  const stubReadyTimeoutMs = parseTimeoutMs(
    process.env.RPC_STUB_READY_TIMEOUT_MS,
    DEFAULT_RPC_STUB_READY_TIMEOUT_MS,
  )
  const anvilReadyTimeoutMs = parseTimeoutMs(
    process.env.ANVIL_READY_TIMEOUT_MS,
    DEFAULT_ANVIL_READY_TIMEOUT_MS,
  )
  const anvilScript = resolveRunAnvilScript(repoRoot)

  if (!existsSync(anvilScript)) {
    throw new Error(
      `[bootstrap-local-rpc] run-anvil-fork.mjs not found at ${anvilScript}. ` +
        'AUTO_START_LOCAL_RPC_CHAIN requires the official Anvil supervisor.',
    )
  }

  const mainnetReadyPort = resolveAnvilPrepareReadyPort('mainnet')
  const baseReadyPort = resolveAnvilPrepareReadyPort('base')
  const [mainnetAlreadyReady, baseAlreadyReady] = await Promise.all([
    anvilPrepareReady(mainnetReadyPort, 1500),
    anvilPrepareReady(baseReadyPort, 1500),
  ])

  if (mainnetAlreadyReady && baseAlreadyReady) {
    log.info(
      '[bootstrap-local-rpc] mainnet+base prepare /ready already up; skip pin refresh and Anvil spawn',
      { mainnetReadyPort, baseReadyPort },
    )
  } else {
    // Single-writer pin refresh before parallel Anvil spawn (avoids mainnet/base clobbering
    // pinned-blocks.local.json and Base hanging on mainnet-only archive probes).
    log.info('[bootstrap-local-rpc] Refreshing pinned-blocks.local.json (mainnet+base) before Anvil spawn…')
    try {
      runRefreshPinnedBlocksLocalBeforeAnvil(repoRoot)
    } catch (err) {
      throw new Error(
        `[bootstrap-local-rpc] pinned-blocks refresh failed before Anvil spawn: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }

    // Parallel Anvil bring-up: wall-clock matches the slower chain, not sum of both.
    await Promise.all([
      ensureAnvilChainUp({
        repoRoot,
        anvilScript,
        chain: 'mainnet',
        port: anvilMainnetPort,
        childRef: 'mainnet',
        readyTimeoutMs: anvilReadyTimeoutMs,
      }),
      ensureAnvilChainUp({
        repoRoot,
        anvilScript,
        chain: 'base',
        port: anvilBasePort,
        childRef: 'base',
        readyTimeoutMs: anvilReadyTimeoutMs,
      }),
    ])
  }

  if (await rpcStubReady(stubPort)) {
    log.info('[bootstrap-local-rpc] RPC stub already ready; skip spawn', { stubPort })
    return
  }

  const backendDir = resolveBackendDir(repoRoot)
  const tsxCli = resolveTsxCli(backendDir)
  log.info('[bootstrap-local-rpc] Starting rpc-stub (POST /api/rpc only)…', {
    stubPort,
    via: tsxCli ? 'node+tsx' : 'yarn+tsx',
    readyTimeoutMs: stubReadyTimeoutMs,
  })

  const stubEnv = {
    ...process.env,
    RPC_STUB_PORT: String(stubPort),
    BACKEND_PORT: String(stubPort),
    BACKEND_CLI_QUIET_STARTUP: '1',
    REACT_APP_LOCAL_ANVIL_FORK: 'true',
  }

  if (tsxCli) {
    rpcStubChild = spawn(process.execPath, [tsxCli, 'src/rpcStubServer.ts'], {
      cwd: backendDir,
      env: stubEnv,
      stdio: 'inherit',
      shell: false,
    })
  } else {
    log.warn('[bootstrap-local-rpc] tsx CLI not resolved; falling back to yarn exec (slower on Windows)')
    rpcStubChild = spawn('yarn', ['exec', 'tsx', 'src/rpcStubServer.ts'], {
      cwd: backendDir,
      env: stubEnv,
      stdio: 'inherit',
      shell: true,
    })
  }
  rpcStubChild.on('error', (err) => {
    log.warn('[bootstrap-local-rpc] rpc-stub spawn failed', { message: err.message })
  })
  rpcStubChild.on('exit', (code, signal) => {
    log.warn('[bootstrap-local-rpc] rpc-stub exited', { code, signal })
    rpcStubChild = null
  })

  const ready = await waitForRpcStubReady(stubPort, stubReadyTimeoutMs)
  if (ready) {
    log.info('[bootstrap-local-rpc] rpc-stub is ready (/readyz)', {
      stubPort,
      hint: `Point browser /api/rpc via REACT_APP_DEV_RPC_STUB_URL=http://127.0.0.1:${stubPort} or setupProxy`,
    })
    return
  }

  const alive = await rpcStubHealthy(stubPort)
  throw new Error(
    `[bootstrap-local-rpc] rpc-stub did not pass /readyz within ${stubReadyTimeoutMs}ms ` +
      `(port=${stubPort}, /health=${alive ? 'up' : 'down'}). ` +
      'Refusing incomplete local RPC chain — check initializeRpcConfig / port conflict.',
  )
}

export async function shutdownBootstrapLocalRpcChildren(): Promise<void> {
  const flushTimeoutMs = (() => {
    const parsed = Number.parseInt(process.env.ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS || '20000', 10)
    return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 20_000
  })()

  const killChildGracefully = async (child: ChildProcess | null, label: string): Promise<void> => {
    if (!child || child.killed) {
      return
    }
    const pid = child.pid
    await new Promise<void>((resolve) => {
      let settled = false
      const finish = (): void => {
        if (settled) {
          return
        }
        settled = true
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(() => {
        try {
          if (process.platform === 'win32' && pid) {
            spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
          } else {
            child.kill('SIGKILL')
          }
        } catch (e) {
          log.warn(`[bootstrap-local-rpc] ${label} force-kill`, {
            error: e instanceof Error ? e.message : String(e),
          })
        }
        finish()
      }, flushTimeoutMs)
      child.once('exit', () => finish())
      try {
        // SIGINT → run-anvil-fork graceful handler → anvil Drop flushes storage.json
        child.kill('SIGINT')
      } catch (e) {
        log.warn(`[bootstrap-local-rpc] ${label} SIGINT`, {
          error: e instanceof Error ? e.message : String(e),
        })
        finish()
      }
    })
  }

  await killChildGracefully(rpcStubChild, 'rpc-stub')
  await killChildGracefully(anvilChild, 'anvil-mainnet')
  await killChildGracefully(anvilBaseChild, 'anvil-base')
  rpcStubChild = null
  anvilChild = null
  anvilBaseChild = null
}
