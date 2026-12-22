#!/usr/bin/env node
/**
 * 启动 Anvil 分叉链（Windows 可用）。
 * 用法: `node scripts/run-anvil-fork.mjs [mainnet|base] [--pinned] [--pinned-json=<path>]`
 *
 * Fork URL 解析顺序（**与** `packages/smart-order-router/scripts/run-integ-shards.mjs` **的 env 三键顺序不同**）：
 * **mainnet（`ANVIL_PREFER_ENV_RPC_FOR_FORK=true`，`.env.defaults` 默认）**：`ANVIL_FORK_URL` → `MAINNET_RPC_URL` / `ETH_RPC_URL` → Alchemy / Chainstack → QuickNode。
 * **mainnet（`ANVIL_PREFER_ENV_RPC_FOR_FORK=false`）**：`ANVIL_FORK_URL` → QuickNode → Alchemy / Chainstack → `MAINNET_RPC_URL` fallback（仍保留 Infura archive）。
 * **base（`ANVIL_PREFER_ENV_RPC_FOR_FORK=true`，`.env.defaults` 默认）**：`ANVIL_FORK_URL_BASE` → `BASE_RPC_URL` / `RPC_URL_8453` → `REACT_APP_RPC_URL_8453` → QuickNode。
 * **base（`ANVIL_PREFER_ENV_RPC_FOR_FORK=false`）**：`ANVIL_FORK_URL_BASE` → QuickNode → `REACT_APP_RPC_URL_8453` → `BASE_RPC_URL` / `RPC_URL_8453` fallback（不含 `GRAPH_NODE_BASE_RPC_URL`）。
 * （勿对 base 仅用 `ANVIL_FORK_URL` 指主网 RPC，否则 `--pinned` 的 Base 块高会失败。）
 * integ 脚本只读 `process.env`；本脚本通过 `envKey()` 对每项优先 `process.env`、再合并仓库根 `.env.defaults` → `.env` → `.env.local`（与 backend `loadRepoEnvDefaults` 一致）。
 *
 * - ANVIL_FORK_URL — mainnet 分叉上游（`run-anvil-fork.mjs mainnet` / bootstrap 8545）
 * - ANVIL_FORK_URL_BASE — base 分叉上游（`run-anvil-fork.mjs base` / bootstrap 8546）；与 `ANVIL_FORK_URL` 分开，避免主网 RPC + Base 块高冲突
 * Foundry fork RPC disk cache（与 `packages/smart-order-router/scripts/run-integ-shards.mjs` 一致）：
 * Foundry **硬编码**写到 `~/.foundry/cache/rpc/<chain>/<block>/storage.json`（`FOUNDRY_DIR` **不会**搬迁该路径）。
 * anvil 布局：`<block>/` 为**目录**且内含 `storage.json`；forge 可能把同一 `<block>` 路径写成**单个文件**（互斥）。
 * 本脚本：在 `~/.foundry/cache/rpc` 下 `mkdir` 目录布局；遇 forge 文件冲突则改用 tip / tip−1。
 * `anvil --cache-path` **只**影响 persisted states（默认 `apps/web/cache`），不改变 fork `storage.json` 根。
 * 缺 `storage.json` 时 Foundry 冷读会 WARN。Windows 上「预热再杀进程」常跳过 Rust Drop、刷不出 storage.json。
 * 对齐 integ-shards：冷启动用安静 `RUST_LOG=error`（**忽略**仓库通用 `RUST_LOG=info`）**单次**拉起长驻进程，避免 WARN 刷屏。
 * `storage.json` 只在 Anvil **干净退出（Rust Drop）** 时写入；进程仍在跑时 pin 目录为空是正常的。
 * 近 tip 自动刷新带滞后（`ANVIL_PINNED_REFRESH_IF_BEHIND`，默认 4096）：pin 仍够新则不换块，便于复用 storage.json。
 * 仅当显式 `ANVIL_NO_STORAGE_CACHING=true` 时传官方 `--no-storage-caching`。
 *
 * 其它环境变量：
 * - UNISWAP_MONOREPO_ROOT — 仓库根（含 .env.defaults）；Playwright globalSetup 会注入，手动跑脚本可不设（用脚本路径推导）
 * - ANVIL_FORK_BLOCK_NUMBER — 传给 `anvil --fork-block-number`（与测试分层、fixture 约定见 apps/web/src/test-fixtures/chain/README.md）
 * - ANVIL_PINNED_BLOCKS_JSON — 可选；与 `--pinned` / `--pinned-json=` 联用时指定 JSON 路径（绝对或相对 cwd）
 * - ANVIL_AUTO_REFRESH_PINNED_LOCAL — 本地 `--pinned` 默认开启：启动前按滞后策略刷新 `pinned-blocks.local.json`；设 `false` 关闭。Playwright（`PLAYWRIGHT_E2E`）**默认关闭**，且忽略 `.env.defaults=true`（仅 shell 显式 `true` 才开），以固定 pin 复用 `storage.json`。
 * - ANVIL_PINNED_REFRESH_IF_BEHIND — tip−pin 超过该值才换块（默认 4096），保 Foundry 磁盘缓存可复用
 * - ANVIL_NO_STORAGE_CACHING — 可选；显式 `true` 才传 `anvil --no-storage-caching`（默认保持磁盘缓存）
 * - ANVIL_PREWARM_FORK_CACHE — 默认关闭（与 integ-shards 一致；Windows 杀进程预热不可靠）。显式 `true` 才尝试预热再重启
 * - ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS — 优雅停机等待 anvil 刷盘的上限（默认 20000）
 * - ANVIL_CACHE_PATH — 可选；覆盖 persisted-states `--cache-path` 根（默认 `apps/web/cache`）
 * - ANVIL_PATH — anvil 可执行文件路径（未设置则在 PATH / ~/.foundry/bin 查找）
 * - ANVIL_PORT — 监听端口（默认 mainnet 8545、base 8546）。若修改，请同步设置 `REACT_APP_LOCAL_ANVIL_RPC_1` / `REACT_APP_LOCAL_ANVIL_RPC_8453` 指向 `http://127.0.0.1:<端口>`。
 * - ANVIL_PREFER_ENV_RPC_FOR_FORK — 默认 `true`（`.env.defaults`）：分叉优先 `MAINNET_RPC_URL`/`ETH_RPC_URL`（含 Infura archive），QuickNode 置后；设为 `false` 则 QuickNode 优先、`MAINNET_RPC_URL` 作末位 fallback。
 * - ANVIL_SKIP_FILE_ENV_PROXY — 默认 `true`：anvil 子进程不继承 `.env` 的 HTTP_PROXY（避免 Clash 下 reqwest TLS 失败）；需代理出站时设为 `false`。
 * - ANVIL_ENABLE_EIP7702_DELEGATION — 未设时随 `REACT_APP_LOCAL_ANVIL_FORK=true` 在 prepare 写入 7702 designator（本地 prod 对齐）；Playwright webServer 显式 `false`。
 * - ANVIL_FORK_RETRIES — 传给 anvil `--retries`（Foundry 官方 fork 上游重试次数；等价于 `forge test --fork-retries`，默认 5）。
 * - ANVIL_FORK_RETRY_BACKOFF — 传给 anvil `--fork-retry-backoff`（等价于 forge `--fork-retry-backoff`）。
 * - ANVIL_FORK_TIMEOUT_MS — 传给 anvil `--timeout`（fork 模式 upstream JSON-RPC 超时 ms，默认 45000）。
 *
 * CLI 额外参数（与 mainnet|base 任意顺序）：
 * - `--pinned` — 从 `pinned-blocks.local.json`（若存在）否则 `pinned-blocks.json` 否则 `pinned-blocks.example.json` 读取当前模式的 `forkBlockNumber`
 * - `--pinned-json=<path>` — 同上但强制使用该文件（可单独出现，隐含启用 pinned）
 * - RUST_LOG — 热缓存时沿用；冷缓存时由本脚本改为 `error`（与 integ-shards 一致），除非显式设置 `ANVIL_RUST_LOG`
 * - ANVIL_RUST_LOG — Anvil 子进程专用；冷/热均优先于通用 `RUST_LOG`（冷默认 `error`，热默认 `warn`）
 *
 * 说明：Anvil 退出时可能出现的 `GoAway { error_code: NO_ERROR }` 是 HTTP/2 正常关闭，不是故障。
 */

import {
  readFileSync,
  existsSync,
  mkdirSync,
  unlinkSync,
  lstatSync,
} from 'fs'
import { join, resolve, isAbsolute, dirname } from 'path'
import { tmpdir, homedir } from 'os'
import { fileURLToPath } from 'url'
import { spawn, spawnSync, execFileSync } from 'child_process'
import net from 'node:net'
import { getAppsWebRoot, getRepoRootDir } from './utils/repoPaths.mjs'
import { runPrepareAnvilTestWallets } from './runPrepareAnvilTestWallets.mjs'
import { resolveAnvilForkUrlCandidates } from './anvilForkUrlCandidates.mjs'
import { isFlakyPublicForkRpcUrl, reorderForkUrlsByProbe, excludeQuickNodeBaseNetworkMismatchUrls, isQuickNodeBaseForkUrl, isQuickNodeNetworkMismatchMessage, isAnvilTlsHandshakeEofMessage } from './probeRpcUrl.mjs'
import { probeAnvilForkStateConformance } from './forkArchiveStateProbe.mjs'
import { startAnvilReadyServer } from '../playwright/anvil-e2e-ready-server.mjs'
import {
  DEFAULT_ANVIL_RUST_LOG_WARM,
  parsePinnedRefreshIfBehind,
  resolveAnvilChildRustLog,
  resolveAnvilShutdownFlushTimeoutMs,
  resolveFoundryRpcStorageJsonPath,
  shouldAutoRefreshPinnedLocal as resolveShouldAutoRefreshPinnedLocal,
} from './anvilForkCachePolicy.mjs'

/** @deprecated use DEFAULT_ANVIL_RUST_LOG_WARM — kept for early childEnv bootstrap before warm/cold known */
const DEFAULT_ANVIL_RUST_LOG = DEFAULT_ANVIL_RUST_LOG_WARM

const ANVIL_RPC_READY_TIMEOUT_MS = 30_000
const ANVIL_PREPARE_MAX_ATTEMPTS = 2

/** Wait until eth_chainId succeeds (port open ≠ fork RPC ready). */
async function waitForAnvilRpcReady(rpcHttpUrl, timeoutMs = ANVIL_RPC_READY_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(rpcHttpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
        signal: AbortSignal.timeout(5_000),
      })
      const json = await res.json()
      if (json?.result) {
        return
      }
    } catch {
      // retry until deadline
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Anvil RPC not ready at ${rpcHttpUrl} within ${timeoutMs}ms`)
}

/**
 * Foundry official tx-pool reset after fork boot — drops stale upstream mempool txs before the first
 * local block is mined (otherwise `ReadyTransactionMiner` logs `nonce too low` / skips invalid replay).
 * @see https://www.getfoundry.sh/anvil/custom-methods/#transaction-pool
 */
async function clearAnvilForkTransactionPool(rpcHttpUrl) {
  try {
    const res = await fetch(rpcHttpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'anvil_dropAllTransactions', params: [] }),
      signal: AbortSignal.timeout(15_000),
    })
    const json = await res.json()
    if (json?.error) {
      console.warn(
        '[anvil] anvil_dropAllTransactions failed (upgrade Foundry if missing):',
        json.error.message ?? json.error,
      )
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn('[anvil] anvil_dropAllTransactions unreachable:', message)
  }
}

/** Drop cross-run snapshot id before first prepare on a fresh Anvil child (avoids stale `evm_revert`). */
function clearPrepareSnapshotDiskCache(rpcHttpUrl) {
  try {
    const explicitDir = envKey('ANVIL_PREPARE_SNAPSHOT_DIR') || envKey('REACT_APP_ANVIL_PREPARE_SNAPSHOT_DIR')
    const cacheDir = explicitDir || join(tmpdir(), 'uniswap-anvil-prepare-snapshot')
    let port = '8545'
    try {
      port = new URL(rpcHttpUrl).port || port
    } catch {
      /* keep default */
    }
    unlinkSync(join(cacheDir, `snapshot-${port}.json`))
  } catch {
    /* cache miss */
  }
}

function runPrepareAnvilTestWalletsWithRetry(rpcHttpUrl, maxAttempts = ANVIL_PREPARE_MAX_ATTEMPTS) {
  let lastErr
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      runPrepareAnvilTestWallets(rpcHttpUrl)
      return
    } catch (err) {
      lastErr = err
      if (attempt < maxAttempts) {
        console.warn(`[anvil] prepareAnvilTestWallets attempt ${attempt} failed, retrying…`)
      }
    }
  }
  throw lastErr
}

/**
 * Persisted-states `--cache-path` root (gitignored `apps/web/cache`).
 * Override with `ANVIL_CACHE_PATH` (absolute or relative to cwd).
 * Does **not** relocate Foundry fork `storage.json` (hardcoded under `~/.foundry`).
 */
function resolveFoundryCachePath() {
  const explicit = envKey('ANVIL_CACHE_PATH')
  if (explicit) {
    return isAbsolute(explicit) ? explicit : resolve(process.cwd(), explicit)
  }
  return join(getAppsWebRoot(), 'cache')
}

/**
 * Foundry hardcodes fork RPC disk cache under `~/.foundry/cache/rpc`
 * (`FOUNDRY_DIR` does **not** relocate it — same as run-integ-shards.mjs).
 * @param {'mainnet' | 'base'} chain
 * @param {string | number} blockNum
 */
function resolveFoundryRpcBlockDir(chain, blockNum) {
  return join(homedir(), '.foundry', 'cache', 'rpc', chain, String(blockNum))
}

/** `@returns {string}` `~/.foundry/cache/rpc` — anvil fork disk cache root. */
function resolveAnvilForkRpcCacheRoot() {
  return join(homedir(), '.foundry', 'cache', 'rpc')
}

/**
 * Ensure anvil can open `…/<block>/storage.json` (directory layout).
 * If a forge **file** cache occupies `<block>`, leave it — caller should pick another pin.
 * @param {'mainnet' | 'base'} chain
 * @param {string | number} blockNum
 * @returns {'ready' | 'created' | 'forge-file-conflict'}
 */
function ensureAnvilRpcBlockDir(chain, blockNum) {
  const blockDir = resolveFoundryRpcBlockDir(chain, blockNum)
  const parent = dirname(blockDir)
  try {
    mkdirSync(parent, { recursive: true })
    if (existsSync(blockDir)) {
      const st = lstatSync(blockDir)
      if (st.isFile()) {
        return 'forge-file-conflict'
      }
      return 'ready'
    }
    mkdirSync(blockDir, { recursive: true })
    return 'created'
  } catch {
    return 'created'
  }
}

/**
 * Ensure fork RPC cache dirs exist; on forge file conflict at pin, try pin−1 once.
 * @param {'mainnet' | 'base'} mode
 * @param {string} [blockNum] decimal fork block
 * @returns {{ rpcRoot: string, blockNum: string | undefined, layout: 'ready' | 'created' | 'forge-file-conflict' | 'skipped' }}
 */
function ensureAnvilForkCacheRoot(mode, blockNum) {
  const rpcRoot = resolveAnvilForkRpcCacheRoot()
  try {
    mkdirSync(rpcRoot, { recursive: true })
  } catch {
    /* non-fatal */
  }
  const block = String(blockNum ?? '').trim()
  if ((mode !== 'mainnet' && mode !== 'base') || !/^\d+$/.test(block)) {
    if (mode === 'mainnet' || mode === 'base') {
      try {
        mkdirSync(join(rpcRoot, mode), { recursive: true })
      } catch {
        /* non-fatal */
      }
    }
    return { rpcRoot, blockNum: undefined, layout: 'skipped' }
  }
  let layout = ensureAnvilRpcBlockDir(mode, block)
  let effectiveBlock = block
  if (layout === 'forge-file-conflict') {
    const alt = String(Math.max(0, Number.parseInt(block, 10) - 1))
    console.warn(
      `[anvil] block ${block} is a forge file cache at ${resolveFoundryRpcBlockDir(mode, block)}; using ${alt} for anvil dir layout`,
    )
    effectiveBlock = alt
    layout = ensureAnvilRpcBlockDir(mode, effectiveBlock)
  }
  return { rpcRoot, blockNum: effectiveBlock, layout }
}

/** Absolute path anvil opens for fork disk cache at this pin (`…/storage.json`). */
function resolveForkBlockStorageJsonPath(mode, blockNum) {
  const block = String(blockNum ?? '').trim()
  if ((mode !== 'mainnet' && mode !== 'base') || !/^\d+$/.test(block)) {
    return null
  }
  return resolveFoundryRpcStorageJsonPath(homedir(), mode, block)
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Wait until Foundry has flushed storage.json after a graceful anvil stop. */
async function waitForForkStorageJson(storagePath, timeoutMs) {
  if (!storagePath) {
    return false
  }
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(storagePath)) {
      return true
    }
    await sleepMs(200)
  }
  return existsSync(storagePath)
}

function resolveAnvilShutdownFlushTimeoutMsFromEnv() {
  return resolveAnvilShutdownFlushTimeoutMs(envKey('ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS'))
}

/**
 * Official Foundry flushes storage.json on process Drop (clean exit), not on hard kill.
 * Forward SIGINT/SIGTERM to anvil and wait so the next start can hit disk cache (no cold WARN).
 */
function installAnvilGracefulShutdown(child, mode, blockNum) {
  const storagePath = resolveForkBlockStorageJsonPath(mode, blockNum)
  const flushTimeoutMs = resolveAnvilShutdownFlushTimeoutMsFromEnv()
  let shuttingDown = false

  const forceKillAnvil = () => {
    try {
      if (process.platform === 'win32' && child.pid) {
        execFileSync(
          process.env.SystemRoot
            ? `${process.env.SystemRoot}\\System32\\taskkill.exe`
            : 'taskkill',
          ['/PID', String(child.pid), '/T', '/F'],
          { stdio: 'ignore' },
        )
      } else {
        child.kill('SIGKILL')
      }
    } catch {
      /* ignore */
    }
  }

  const shutdown = (signal) => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    console.log(`[anvil] ${signal}: stopping Anvil so Foundry can flush storage.json…`)
    try {
      child.kill('SIGINT')
    } catch {
      forceKillAnvil()
      process.exit(1)
      return
    }
    const forceTimer = setTimeout(() => {
      console.warn(`[anvil] flush wait exceeded ${flushTimeoutMs}ms; force-killing Anvil`)
      forceKillAnvil()
      process.exit(1)
    }, flushTimeoutMs)
    child.once('exit', () => {
      clearTimeout(forceTimer)
      if (storagePath && existsSync(storagePath)) {
        console.log(`[anvil] Foundry fork cache flushed: ${storagePath}`)
      } else if (storagePath) {
        console.warn(`[anvil] storage.json missing after stop (cache incomplete): ${storagePath}`)
      }
      process.exit(0)
    })
  }

  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
}

/**
 * Cold-cache prewarm: Foundry WARN on missing storage.json is unavoidable on first open.
 * Re-spawning after a prewarm kill is unreliable on Windows (SIGTERM/taskkill skip Rust Drop),
 * so default is **off** — prefer quiet RUST_LOG on the long-lived process (run-integ-shards).
 * Opt in with ANVIL_PREWARM_FORK_CACHE=true.
 */
function shouldPrewarmForkStorageCache() {
  if (shouldDisableStorageCaching()) {
    return false
  }
  return envTruthy('ANVIL_PREWARM_FORK_CACHE')
}

/**
 * @param {string} forkUrl
 * @param {string[]} anvilTailArgs
 * @param {string} storagePath
 */
async function prewarmForkStorageCache(forkUrl, anvilTailArgs, storagePath) {
  console.log('[anvil] cold fork cache — prewarming storage.json (quiet RUST_LOG)…')
  const savedRustLog = childEnv.RUST_LOG
  childEnv.RUST_LOG = 'error'
  let child
  try {
    child = await spawnAnvilAndWaitForPort(forkUrl, anvilTailArgs, {
      skipPrepare: true,
      skipReadyServer: true,
    })
  } finally {
    if (savedRustLog === undefined) {
      delete childEnv.RUST_LOG
    } else {
      childEnv.RUST_LOG = savedRustLog
    }
  }
  try {
    child.kill('SIGINT')
  } catch {
    /* ignore */
  }
  const flushTimeoutMs = resolveAnvilShutdownFlushTimeoutMsFromEnv()
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        if (process.platform === 'win32' && child.pid) {
          execFileSync(
            process.env.SystemRoot
              ? `${process.env.SystemRoot}\\System32\\taskkill.exe`
              : 'taskkill',
            ['/PID', String(child.pid), '/T', '/F'],
            { stdio: 'ignore' },
          )
        } else {
          child.kill('SIGKILL')
        }
      } catch {
        /* ignore */
      }
      resolve()
    }, flushTimeoutMs)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  // Port must be free before the long-lived anvil binds.
  const portFreeDeadline = Date.now() + 15_000
  while (Date.now() < portFreeDeadline) {
    if (!(await portOpen('127.0.0.1', Number(listenPort)))) {
      break
    }
    await sleepMs(200)
  }
  if (await waitForForkStorageJson(storagePath, 5_000)) {
    console.log(`[anvil] prewarm complete — cache ready: ${storagePath}`)
    return true
  }
  console.warn('[anvil] prewarm did not produce storage.json; continuing (may see Foundry cold-cache WARN)')
  return false
}

/** 启动前检测本机端口是否可 bind，避免 Anvil 报 os error 10048（Windows）/ EADDRINUSE。 */
function assertPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        reject(
          new Error(
            `端口 ${port} 已被占用（${host}）。请结束占用进程，或设置 ANVIL_PORT 改用其他端口；若改端口，请同步 REACT_APP_LOCAL_ANVIL_RPC_1 / _8453 指向 http://127.0.0.1:<端口>。`,
          ),
        )
      } else {
        reject(err)
      }
    })
    srv.listen(port, host, () => {
      srv.close((closeErr) => {
        if (closeErr) {
          reject(closeErr)
        } else {
          resolve(undefined)
        }
      })
    })
  })
}

function isRepoRootDir(dir) {
  return (
    existsSync(join(dir, 'packages')) &&
    (existsSync(join(dir, 'apps')) || existsSync(join(dir, 'backend')))
  )
}

/**
 * 优先 UNISWAP_MONOREPO_ROOT（Playwright globalSetup 注入），其次本文件相对路径（不依赖 process.cwd）。
 * getRepoRootDir() 仅依赖 cwd 向上找，在 Turbo/IDE/非 apps/web  cwd 下易误判导致读不到 .env.defaults → forkUrl 空 → exit 1。
 */
function resolveRepoRoot() {
  const fromEnv = process.env.UNISWAP_MONOREPO_ROOT?.trim()
  if (fromEnv) {
    const abs = resolve(fromEnv)
    if (existsSync(join(abs, '.env.defaults'))) return abs
    if (isRepoRootDir(abs)) return abs
  }
  const scriptDir = dirname(fileURLToPath(import.meta.url))
  const fromScript = resolve(scriptDir, '..', '..', '..')
  if (isRepoRootDir(fromScript)) return fromScript
  return getRepoRootDir()
}

const repoRoot = resolveRepoRoot()
const defaultsPath = join(repoRoot, '.env.defaults')
const dotEnvPath = join(repoRoot, '.env')
const localEnvPath = join(repoRoot, '.env.local')

/** 相对 monorepo 根目录的 pinned-blocks 默认路径（与 resolvePinnedBlocksJsonPath 一致）。 */
const DEFAULT_PINNED_REL = join('apps', 'web', 'src', 'test-fixtures', 'chain')

/** @returns {Record<string, string>} */
function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf-8')
  const out = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

/** `.env.defaults` → `.env` → `.env.local`（后者覆盖前者；`process.env` 仍最高优先）。 */
function loadMergedRepoFileEnv() {
  return {
    ...parseDotEnvFile(defaultsPath),
    ...parseDotEnvFile(dotEnvPath),
    ...parseDotEnvFile(localEnvPath),
  }
}

const fileEnv = loadMergedRepoFileEnv()

function envKey(...keys) {
  for (const k of keys) {
    const v = process.env[k] ?? fileEnv[k]
    if (v != null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

/** @param {string[]} keys process.env 优先于 `.env.defaults` */
function envTruthy(...keys) {
  for (const k of keys) {
    const v = process.env[k] ?? fileEnv[k]
    if (v == null || String(v).trim() === '') continue
    const s = String(v).trim().toLowerCase()
    if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true
    if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false
  }
  return false
}

/**
 * Local `--pinned`: refresh near-tip by default (public RPC retention).
 * Playwright: keep committed pin unless shell explicitly opts in (reproducible E2E + storage.json reuse).
 * Do **not** honor `.env.defaults ANVIL_AUTO_REFRESH_PINNED_LOCAL=true` under PLAYWRIGHT_E2E.
 */
function shouldAutoRefreshPinnedLocal() {
  return resolveShouldAutoRefreshPinnedLocal({
    playwrightE2e: envTruthy('PLAYWRIGHT_E2E'),
    processEnvValue: process.env.ANVIL_AUTO_REFRESH_PINNED_LOCAL,
    fileEnvValue: fileEnv.ANVIL_AUTO_REFRESH_PINNED_LOCAL,
  })
}

/**
 * Official Anvil fork disk cache is on by default (production-aligned).
 * Opt out only with explicit `ANVIL_NO_STORAGE_CACHING=true`.
 * @see https://www.getfoundry.sh/anvil/forking#caching
 */
function shouldDisableStorageCaching() {
  return envTruthy('ANVIL_NO_STORAGE_CACHING')
}

/**
 * Foundry fork upstream resilience (Anvil CLI).
 * `anvil --retries` = `forge test --fork-retries`; `--fork-retry-backoff` / `--timeout` match forge fork flags.
 * @returns {string[]}
 */
function resolveAnvilForkNetworkCliArgs() {
  const args = []
  const retriesRaw = envKey('ANVIL_FORK_RETRIES', 'FORK_RETRIES')
  const retriesParsed = retriesRaw ? Number.parseInt(retriesRaw, 10) : 5
  if (Number.isFinite(retriesParsed) && retriesParsed >= 0) {
    args.push('--retries', String(retriesParsed))
  }

  const backoff = envKey('ANVIL_FORK_RETRY_BACKOFF', 'FORK_RETRY_BACKOFF')
  if (backoff) {
    args.push('--fork-retry-backoff', backoff)
  }

  const timeoutRaw = envKey('ANVIL_FORK_TIMEOUT_MS', 'FORK_TIMEOUT_MS', 'ANVIL_FORK_TIMEOUT')
  if (timeoutRaw) {
    const timeoutMs = Number.parseInt(timeoutRaw, 10)
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      args.push('--timeout', String(timeoutMs))
    }
  }

  const gasLimitRaw = envKey('ANVIL_GAS_LIMIT')
  if (gasLimitRaw) {
    args.push('--gas-limit', gasLimitRaw)
  } else if (envTruthy('PLAYWRIGHT_E2E')) {
    args.push('--gas-limit', '30000000')
    args.push('--disable-block-gas-limit')
  }

  return args
}

/** @returns {{ retries: number, backoff?: string, timeoutMs?: number }} */
function resolveAnvilForkNetworkConfigForLog() {
  const retriesRaw = envKey('ANVIL_FORK_RETRIES', 'FORK_RETRIES')
  const retriesParsed = retriesRaw ? Number.parseInt(retriesRaw, 10) : 5
  const backoff = envKey('ANVIL_FORK_RETRY_BACKOFF', 'FORK_RETRY_BACKOFF')
  const timeoutRaw = envKey('ANVIL_FORK_TIMEOUT_MS', 'FORK_TIMEOUT_MS', 'ANVIL_FORK_TIMEOUT')
  const timeoutMs = timeoutRaw ? Number.parseInt(timeoutRaw, 10) : undefined
  return {
    retries: Number.isFinite(retriesParsed) && retriesParsed >= 0 ? retriesParsed : 5,
    ...(backoff ? { backoff } : {}),
    ...(Number.isFinite(timeoutMs) && timeoutMs > 0 ? { timeoutMs } : {}),
  }
}

/**
 * @param {string[]} argvSlice `process.argv.slice(2)`
 * @returns {{ mode: 'mainnet' | 'base', usePinnedJson: boolean, pinnedJsonExplicit: string }}
 */
function parseForkCli(argvSlice) {
  let mode = 'mainnet'
  let usePinnedJson = false
  let pinnedJsonExplicit = ''
  for (const a of argvSlice) {
    if (a === 'base') {
      mode = 'base'
      continue
    }
    if (a === 'mainnet') {
      mode = 'mainnet'
      continue
    }
    if (a === '--pinned') {
      usePinnedJson = true
      continue
    }
    if (a.startsWith('--pinned-json=')) {
      usePinnedJson = true
      pinnedJsonExplicit = a.slice('--pinned-json='.length).trim()
      continue
    }
  }
  return { mode, usePinnedJson, pinnedJsonExplicit }
}

/**
 * @param {string} explicitFromFlag `--pinned-json=` 路径，可为空
 */
function resolvePinnedBlocksJsonPath(explicitFromFlag) {
  if (explicitFromFlag) {
    const p = explicitFromFlag.trim()
    return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p)
  }
  const fromEnv = envKey('ANVIL_PINNED_BLOCKS_JSON')
  if (fromEnv) {
    return isAbsolute(fromEnv) ? resolve(fromEnv) : resolve(process.cwd(), fromEnv)
  }
  const local = join(repoRoot, DEFAULT_PINNED_REL, 'pinned-blocks.local.json')
  const canonical = join(repoRoot, DEFAULT_PINNED_REL, 'pinned-blocks.json')
  if (existsSync(local)) {
    return local
  }
  if (existsSync(canonical)) {
    return canonical
  }
  return canonical
}

/**
 * @param {'mainnet' | 'base'} mode
 * @param {string} jsonFilePath
 * @returns {string}
 */
function readForkBlockFromPinnedJson(mode, jsonFilePath) {
  if (!existsSync(jsonFilePath)) {
    console.error(`❌ --pinned: 文件不存在: ${jsonFilePath}`)
    process.exit(1)
  }
  let data
  try {
    data = JSON.parse(readFileSync(jsonFilePath, 'utf-8'))
  } catch (e) {
    console.error(`❌ --pinned: JSON 解析失败: ${jsonFilePath}`, e?.message || e)
    process.exit(1)
  }
  const key = mode === 'base' ? 'base' : 'mainnet'
  const entry = data[key]
  if (!entry || typeof entry.forkBlockNumber !== 'string') {
    console.error(`❌ --pinned: 缺少 "${key}.forkBlockNumber"，文件: ${jsonFilePath}`)
    process.exit(1)
  }
  const n = entry.forkBlockNumber.trim()
  if (!/^\d+$/.test(n)) {
    console.error(`❌ --pinned: "${key}.forkBlockNumber" 须为非负整数字符串，当前: ${JSON.stringify(n)}`)
    process.exit(1)
  }
  return n
}

const forkCli = parseForkCli(process.argv.slice(2))
const mode = forkCli.mode

function buildQuickNodeForkUrl() {
  const name = envKey(
    'REACT_APP_QUICKNODE_ENDPOINT_NAME',
    'QUICKNODE_ENDPOINT_NAME',
  )
  const token = envKey(
    'REACT_APP_QUICKNODE_ENDPOINT_TOKEN',
    'QUICKNODE_ENDPOINT_TOKEN',
  )
  if (!name || !token) return null
  return mode === 'base'
    ? `https://${name}.base-mainnet.quiknode.pro/${token}`
    : `https://${name}.quiknode.pro/${token}`
}

/**
 * Ordered fork RPC candidates (deduped). Explicit chain fork URL wins; otherwise env order applies.
 * @returns {string[]}
 */
function resolveForkUrlCandidates() {
  const mergedEnv = { ...fileEnv }
  for (const key of Object.keys(process.env)) {
    const v = process.env[key]
    if (v != null && String(v).trim() !== '') {
      mergedEnv[key] = String(v).trim()
    }
  }
  return resolveAnvilForkUrlCandidates({
    mode,
    env: mergedEnv,
    preferEnvRpc: envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK'),
    quickNodeUrl: buildQuickNodeForkUrl(),
    playwrightE2e: envTruthy('PLAYWRIGHT_E2E'),
    repoRoot,
  })
}

const forkUrlCandidates = resolveForkUrlCandidates()
const forkUrl = forkUrlCandidates[0] ?? null

if (forkUrlCandidates.length === 0) {
  console.error('❌ 未配置分叉 RPC。任选其一：')
  console.error(
    mode === 'base' ? '   - 设置 ANVIL_FORK_URL_BASE' : '   - 设置 ANVIL_FORK_URL',
  )
  if (mode === 'base') {
    console.error('   - 或 BASE_RPC_URL / GRAPH_NODE_BASE_RPC_URL / REACT_APP_RPC_URL_8453')
  } else {
    console.error('   - 或 ETH_RPC_URL / MAINNET_RPC_URL')
  }
  console.error('   - 或在 .env.defaults 中配置 REACT_APP_QUICKNODE_ENDPOINT_NAME 与 TOKEN')
  console.error('   - 若 QuickNode 在本机 anvil 上 TLS 失败：ANVIL_PREFER_ENV_RPC_FOR_FORK=true（先 ETH_RPC_URL / MAINNET_RPC_URL）')
  console.error(`   [debug] repoRoot=${repoRoot}`)
  console.error(`   [debug] .env.defaults exists=${existsSync(defaultsPath)} path=${defaultsPath}`)
  process.exit(1)
}

/**
 * 控制台打印用：避免在日志中泄露 fork URL 里的 Infura project id、路径长 hex、QuickNode token 等。
 * 若仅配置了 QuickNode token 而 forkUrl 实为 Infura，旧逻辑 `split(quicknodeToken)` 不会改写 URL，会整条泄露。
 */
function redactForkUrlForLog(url, quicknodeToken) {
  let u = String(url)
  if (quicknodeToken && u.includes(quicknodeToken)) {
    u = u.split(quicknodeToken).join('***')
  }
  u = u.replace(/(\/v3\/)([a-fA-F0-9]{32})(?=\?|#|\/|$)/gi, '$1***')
  u = u.replace(/(\/v2\/)([a-zA-Z0-9_-]{24,})(?=\?|#|\/|$)/g, '$1***')
  u = u.replace(/\/([a-fA-F0-9]{20,})(?=[/?#]|$)/gi, '/***')
  return u
}

const tokenForLog =
  envKey('REACT_APP_QUICKNODE_ENDPOINT_TOKEN', 'QUICKNODE_ENDPOINT_TOKEN') ||
  ''
const forkUrlRedacted = redactForkUrlForLog(forkUrl, tokenForLog)

const defaultAnvilPort = mode === 'base' ? '8546' : '8545'
const listenPort = envKey('ANVIL_PORT') || defaultAnvilPort

let blockNum = envKey('ANVIL_FORK_BLOCK_NUMBER')
let pinnedBlocksSourcePath = ''
if (!blockNum && forkCli.usePinnedJson) {
  pinnedBlocksSourcePath = resolvePinnedBlocksJsonPath(forkCli.pinnedJsonExplicit)
  blockNum = readForkBlockFromPinnedJson(mode, pinnedBlocksSourcePath)
} else if (blockNum && forkCli.usePinnedJson) {
  console.log('[anvil] 已设置 ANVIL_FORK_BLOCK_NUMBER，优先于 --pinned')
}

function findAnvil() {
  if (process.env.ANVIL_PATH && existsSync(process.env.ANVIL_PATH)) {
    return process.env.ANVIL_PATH
  }
  const home = process.env.USERPROFILE || process.env.HOME
  if (home) {
    const foundryBin =
      process.platform === 'win32'
        ? join(home, '.foundry', 'bin', 'anvil.exe')
        : join(home, '.foundry', 'bin', 'anvil')
    if (existsSync(foundryBin)) return foundryBin
  }
  const which = process.platform === 'win32' ? 'where' : 'which'
  const w = spawnSync(which, ['anvil'], { encoding: 'utf8', shell: true })
  if (w.status === 0 && w.stdout) {
    const first = w.stdout.trim().split(/\r?\n/)[0]
    if (first && existsSync(first)) return first
  }
  return 'anvil'
}

const anvilBin = findAnvil()

const childEnv = { ...process.env }
// anvil (reqwest) only reads process env — merged `.env.local` proxy must reach the child on Windows/Clash.
// Playwright sets ANVIL_SKIP_FILE_ENV_PROXY=1 so anvil uses direct TLS (HTTP_PROXY often breaks reqwest CONNECT).
const skipFileEnvProxy = envTruthy('ANVIL_SKIP_FILE_ENV_PROXY')
for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY']) {
  if (skipFileEnvProxy) {
    delete childEnv[key]
    continue
  }
  if (process.env[key] === undefined && fileEnv[key]) {
    childEnv[key] = fileEnv[key]
  }
}
if (childEnv.RUST_LOG === undefined || childEnv.RUST_LOG === '') {
  childEnv.RUST_LOG = envKey('ANVIL_RUST_LOG') || DEFAULT_ANVIL_RUST_LOG
}

console.log('[anvil] 模式:', mode)
if (existsSync(defaultsPath)) {
  console.log(
    '[anvil] 已合并仓库根目录 .env.defaults → .env → .env.local（shell 环境变量优先）',
  )
}
if (envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK') && !envKey('ANVIL_FORK_URL')) {
  console.log(
    '[anvil] ANVIL_PREFER_ENV_RPC_FOR_FORK：分叉优先 ETH_RPC_URL / MAINNET_RPC_URL（或 Base 等价），QuickNode 置后',
  )
}
if (/infura\.io/i.test(forkUrl)) {
  const infuraHint = envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK')
    ? '失败时将自动尝试 Alchemy / Chainstack / QuickNode 等备用 fork-url。'
    : 'QuickNode / Alchemy / Chainstack 失败后将 fallback 到 MAINNET_RPC_URL；或设 ANVIL_FORK_URL 指定 archive 上游。'
  console.warn(`[anvil] 首选 fork-url 指向 Infura：分叉会产生大量 RPC，易触发 429。${infuraHint}`)
}
if (forkUrlCandidates.length > 1) {
  console.log(`[anvil] 已配置 ${forkUrlCandidates.length} 个 fork-url 候选（失败时自动切换）`)
}
console.log('[anvil] 首选 fork-url:', forkUrlRedacted)
if (pinnedBlocksSourcePath) {
  console.log('[anvil] fork-block-number 来自 pinned JSON:', pinnedBlocksSourcePath)
}
if (blockNum) console.log('[anvil] fork-block-number:', blockNum)
console.log('[anvil] 可执行文件:', anvilBin)
console.log(
  `[anvil] RUST_LOG=${childEnv.RUST_LOG} （调试: RUST_LOG=debug 或 ANVIL_RUST_LOG=debug）`,
)
console.log(
  '[anvil] 提示：下方 Anvil 会打印 Foundry 默认测试账户/私钥（公知测试用），勿当生产密钥或随日志外传。',
)
console.log('[anvil] 监听端口:', listenPort, `(默认 mainnet 8545 / base 8546；覆盖: ANVIL_PORT)`)
if (envKey('ANVIL_PORT')) {
  const chainRpcHint = mode === 'base' ? '8453' : '1'
  console.warn(
    `[anvil] 已使用 ANVIL_PORT=${listenPort}：请为 rpc-stub / 直连前端设置 REACT_APP_LOCAL_ANVIL_RPC_${chainRpcHint}=http://127.0.0.1:${listenPort}`,
  )
}
{
  const forkNet = resolveAnvilForkNetworkConfigForLog()
  const parts = [`--retries=${forkNet.retries} (forge --fork-retries 等价)`]
  if (forkNet.backoff) parts.push(`--fork-retry-backoff=${forkNet.backoff}`)
  if (forkNet.timeoutMs) parts.push(`--timeout=${forkNet.timeoutMs}ms`)
  console.log('[anvil] fork upstream:', parts.join(', '))
}

function portOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
  })
}

const ANVIL_FORK_CONNECT_TIMEOUT_MS = Number.parseInt(
  envKey('ANVIL_FORK_CONNECT_TIMEOUT_MS') || '90000',
  10,
)

/**
 * @param {string} candidateForkUrl
 * @param {string[]} anvilArgs tail args (port, optional block number)
 * @param {{ skipPrepare?: boolean, skipReadyServer?: boolean }} [options]
 * @returns {Promise<import('node:child_process').ChildProcess>}
 */
function spawnAnvilAndWaitForPort(candidateForkUrl, anvilArgs, options = {}) {
  const skipPrepare = options.skipPrepare === true
  const skipReadyServer = options.skipReadyServer === true
  return new Promise((resolve, reject) => {
    const args = ['--fork-url', candidateForkUrl, ...anvilArgs]
    const useShell =
      process.platform === 'win32' &&
      !String(anvilBin).toLowerCase().endsWith('.exe') &&
      !isAbsolute(anvilBin)

    const child = spawn(anvilBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: childEnv,
      shell: useShell,
      windowsHide: true,
    })

    let settled = false
    let bootstrapping = false
    let stderrTail = ''
    const deadline = Date.now() + ANVIL_FORK_CONNECT_TIMEOUT_MS

    const finish = (err, result) => {
      if (settled) return
      settled = true
      clearInterval(poll)
      if (err) reject(err)
      else resolve(result)
    }

    child.stdout?.on('data', (chunk) => process.stdout.write(chunk))
    child.stderr?.on('data', (chunk) => {
      const text = String(chunk)
      stderrTail = (stderrTail + text).slice(-4000)
      process.stderr.write(chunk)
    })

    child.on('error', (err) => {
      finish(err)
    })

    child.on('exit', (code, signal) => {
      if (settled) return
      const detail = stderrTail.trim() || `exit code ${code ?? 'null'}${signal ? ` signal ${signal}` : ''}`
      finish(new Error(detail))
    })

    const poll = setInterval(async () => {
      if (settled || bootstrapping) return
      if (await portOpen('127.0.0.1', Number(listenPort))) {
        bootstrapping = true
        const rpcHttpUrl = `http://127.0.0.1:${listenPort}`
        try {
          await waitForAnvilRpcReady(rpcHttpUrl)
          await clearAnvilForkTransactionPool(rpcHttpUrl)
          // Production lifecycle (mainnet + base): bind → RPC ready → prepare → conformance → /ready.
          // Do not publish /ready on a pruned fork: Anvil may serve eth_chainId while
          // eth_getCode / eth_getStorageAt / eth_call fail with historical state N/A.
          if (!skipPrepare) {
            clearPrepareSnapshotDiskCache(rpcHttpUrl)
            runPrepareAnvilTestWalletsWithRetry(rpcHttpUrl)
            console.log(`[anvil] Prepared Playwright test wallets (${mode}) at`, rpcHttpUrl)
            const conformance = await probeAnvilForkStateConformance(rpcHttpUrl, { mode })
            if (!conformance.ok) {
              throw new Error(
                `forkStateConformance: ${conformance.reason ?? 'unknown'} ${JSON.stringify(conformance.details ?? {})}`,
              )
            }
            console.log(`[anvil] Fork state conformance OK (${mode}) at`, rpcHttpUrl)
          }
          if (!skipReadyServer) {
            const readyServer = await startAnvilReadyServer(mode, {
              anvilRpcUrl: rpcHttpUrl,
              checkForkState: !skipPrepare,
              bootConformance: !skipPrepare ? { ok: true, details: {} } : undefined,
            })
            child.on('exit', () => {
              readyServer.close()
            })
            console.log(
              `[anvil] ${mode} prepare readiness:`,
              `http://127.0.0.1:${readyServer.port}/ready`,
            )
          }
        } catch (err) {
          child.kill('SIGTERM')
          const message = err instanceof Error ? err.message : String(err)
          const label = message.includes('forkStateConformance')
            ? 'forkStateConformance failed'
            : 'prepareAnvilTestWallets failed'
          finish(new Error(`${label} for ${rpcHttpUrl}: ${message}`))
          return
        }
        finish(undefined, child)
        return
      }
      if (Date.now() > deadline) {
        child.kill('SIGTERM')
        finish(new Error(`Anvil did not listen on 127.0.0.1:${listenPort} within ${ANVIL_FORK_CONNECT_TIMEOUT_MS}ms`))
      }
    }, 400)
  })
}

async function startAnvilChild() {
  const portNum = Number(listenPort)
  if (!Number.isFinite(portNum) || portNum < 1 || portNum > 65535) {
    console.error('❌ ANVIL_PORT 无效:', listenPort)
    process.exit(1)
  }
  try {
    await assertPortFree(portNum, '127.0.0.1')
  } catch (err) {
    console.error('❌', err instanceof Error ? err.message : err)
    process.exit(1)
  }

  // Local `--pinned`: refresh gitignored pinned-blocks.local.json only when tip−pin is too far
  // (hysteresis) so Foundry storage.json disk cache can hit across restarts.
  if (
    forkCli.usePinnedJson &&
    !forkCli.pinnedJsonExplicit &&
    !envKey('ANVIL_FORK_BLOCK_NUMBER') &&
    shouldAutoRefreshPinnedLocal()
  ) {
    try {
      const { refreshPinnedBlocksLocal } = await import('./refreshPinnedBlocksLocal.mjs')
      console.log('[anvil] auto-refresh pinned-blocks.local.json (near-tip, hysteresis)…')
      await refreshPinnedBlocksLocal({
        repoRoot,
        chains: [mode],
        lag: Number.parseInt(envKey('ANVIL_PINNED_BLOCK_LAG') || '64', 10) || 64,
        refreshIfBehind:
          parsePinnedRefreshIfBehind(envKey('ANVIL_PINNED_REFRESH_IF_BEHIND')),

      })
      pinnedBlocksSourcePath = resolvePinnedBlocksJsonPath('')
      blockNum = readForkBlockFromPinnedJson(mode, pinnedBlocksSourcePath)
      console.log('[anvil] fork-block-number (after refresh check):', blockNum)
    } catch (err) {
      console.warn(
        '[anvil] auto-refresh pinned local failed (continuing with existing pin):',
        err instanceof Error ? err.message : err,
      )
    }
  }

  // Production-aligned: Foundry fork disk cache on unless explicitly disabled.
  const noStorageCaching = shouldDisableStorageCaching()
  const anvilTailArgs = [...resolveAnvilForkNetworkCliArgs(), '--port', listenPort]
  let storagePath = null
  if (noStorageCaching) {
    anvilTailArgs.push('--no-storage-caching')
    console.log('[anvil] --no-storage-caching (ANVIL_NO_STORAGE_CACHING=true)')
  } else {
    const ensured = ensureAnvilForkCacheRoot(mode, blockNum)
    if (ensured.blockNum && ensured.blockNum !== String(blockNum ?? '').trim()) {
      blockNum = ensured.blockNum
    }
    if (ensured.layout === 'forge-file-conflict') {
      console.warn(
        `[anvil] cannot create anvil cache dir at conflicting forge file path for block ${blockNum}`,
      )
    }
    storagePath = resolveForkBlockStorageJsonPath(mode, blockNum)
    console.log(
      `[anvil] fork RPC disk cache: ${ensured.rpcRoot}` +
        (blockNum ? `/${mode}/${blockNum}` : '') +
        ' (Foundry hardcoded ~/.foundry; FOUNDRY_DIR does not relocate)',
    )
    const warm = Boolean(storagePath && existsSync(storagePath))
    childEnv.RUST_LOG = resolveAnvilChildRustLog({
      warm,
      anvilRustLog: envKey('ANVIL_RUST_LOG'),
      rustLog: childEnv.RUST_LOG,
    })
    if (warm) {
      console.log(`[anvil] warm storage.json present — Foundry cold-cache WARN will not appear`)
    } else if (storagePath) {
      console.log(
        `[anvil] cold storage.json — RUST_LOG=${childEnv.RUST_LOG} (integ-shards: hide one-shot Foundry WARN): ${storagePath}`,
      )
      console.log(
        '[anvil] note: Foundry writes storage.json on clean exit (Rust Drop), not while running; Ctrl+C / bootstrap SIGINT flushes it',
      )
    }
    // Persisted-states only; does NOT relocate fork storage.json (Foundry docs / integ-shards).
    anvilTailArgs.push('--cache-path', resolveFoundryCachePath())
  }
  if (blockNum) {
    anvilTailArgs.push('--fork-block-number', blockNum)
    childEnv.ANVIL_FORK_BLOCK_NUMBER = blockNum
    process.env.ANVIL_FORK_BLOCK_NUMBER = blockNum
  }

  console.log('[anvil] 启动… (Ctrl+C 退出)\n')

  let candidates = forkUrlCandidates
  if (mode === 'base') {
    let droppedQuickNodeBaseMismatch = false
    candidates = await excludeQuickNodeBaseNetworkMismatchUrls(candidates, {
      onMismatch: () => {
        droppedQuickNodeBaseMismatch = true
      },
    })
    if (droppedQuickNodeBaseMismatch) {
      console.error(
        '[anvil] QuickNode Base Network mismatch: enable Base (ChainPrism) on this QuickNode endpoint, ' +
          'or set ANVIL_FORK_URL_BASE to a Base archive RPC Anvil can reach.',
      )
    }
    if (candidates.length === 0) {
      console.error('❌ Base fork-url 候选为空（QuickNode Base 未开通且无其它候选）。')
      console.error('   - QuickNode 控制台为该 endpoint 启用 Base / ChainPrism')
      console.error('   - 或设置 ANVIL_FORK_URL_BASE / BASE_RPC_URL')
      process.exit(1)
    }
  }
  const probeEnabled = envKey('ANVIL_PROBE_FORK_URLS') !== 'false'
  if (probeEnabled && candidates.length > 1) {
    const expectedChainIdHex = mode === 'base' ? '0x2105' : '0x1'
    const blockNumberHex =
      blockNum && Number.isFinite(Number.parseInt(String(blockNum), 10))
        ? `0x${Number.parseInt(String(blockNum), 10).toString(16)}`
        : undefined
    console.log('[anvil] 探测 fork-url 可用性（Node fetch，ANVIL_PROBE_FORK_URLS=false 可跳过）…')
    const playwrightE2e = envTruthy('PLAYWRIGHT_E2E')
    // Pinned `--fork-block-number` needs archive state for Foundry genesis accounts; probe those
    // balances for local `yarn dev` as well as Playwright (otherwise publicnode/meowrpc win on
    // chainId-only and Anvil later fails with 403 archive / historical state / 429).
    const requireForkBootstrap = Boolean(blockNumberHex)
    candidates = await reorderForkUrlsByProbe(candidates, {
      expectedChainIdHex,
      blockNumberHex,
      maxProbes: Number.parseInt(envKey('ANVIL_PROBE_FORK_URLS_MAX') || '16', 10),
      requireForkBootstrap,
      mode,
      ...(playwrightE2e && mode === 'mainnet'
        ? { preserveCandidateOrder: true }
        : {
            preserveFirstUrls: envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK')
              ? forkUrlCandidates.filter(
                  (url) =>
                    !isFlakyPublicForkRpcUrl(url) && !/gateway\.tenderly\.co\/public/i.test(url),
                )
              : [],
          }),
    })
    const first = candidates[0]
    if (first && first !== forkUrlCandidates[0]) {
      console.log('[anvil] 探测后将首选 fork-url 调整为:', redactForkUrlForLog(first, tokenForLog))
    }
  }

  if (
    !noStorageCaching &&
    storagePath &&
    !existsSync(storagePath) &&
    shouldPrewarmForkStorageCache() &&
    candidates[0]
  ) {
    try {
      await prewarmForkStorageCache(candidates[0], anvilTailArgs, storagePath)
    } catch (err) {
      console.warn(
        '[anvil] prewarm failed (continuing with cold cache):',
        err instanceof Error ? err.message.split('\n')[0] : err,
      )
    }
  }

  let lastError = null
  let sawQuickNodeBaseNetworkMismatch = false
  let consecutiveTlsEof = 0
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i]
    const label =
      candidates.length > 1
        ? `[anvil] 尝试 fork-url (${i + 1}/${candidates.length}):`
        : '[anvil] fork-url:'
    console.log(label, redactForkUrlForLog(candidate, tokenForLog))

    try {
      const child = await spawnAnvilAndWaitForPort(candidate, anvilTailArgs)
      installAnvilGracefulShutdown(child, mode, blockNum)
      child.on('exit', (code) => {
        process.exit(code ?? 0)
      })
      if (i > 0) {
        console.log('[anvil] 已使用备用 fork-url 成功连接')
      }
      return
    } catch (err) {
      lastError = err
      const message = err instanceof Error ? err.message : String(err)
      if (
        isQuickNodeBaseForkUrl(candidate) &&
        isQuickNodeNetworkMismatchMessage(message)
      ) {
        sawQuickNodeBaseNetworkMismatch = true
        consecutiveTlsEof = 0
        console.error(
          '[anvil] QuickNode Base Network mismatch — enable Base/ChainPrism on this endpoint, or set ANVIL_FORK_URL_BASE.',
        )
      } else if (isAnvilTlsHandshakeEofMessage(message)) {
        consecutiveTlsEof += 1
      } else {
        consecutiveTlsEof = 0
      }
      if (message.includes('prepareAnvilTestWallets failed') || message.includes('forkStateConformance failed')) {
        console.warn('[anvil] prepare / archive / fork-state failed on fork-url:', message.split('\n')[0])
      } else {
        console.warn('[anvil] fork-url 不可用:', message.split('\n')[0])
      }
      // Clash TUN: after QuickNode Base is rejected, public Base RPCs often only yield tls handshake eof.
      if (mode === 'base' && sawQuickNodeBaseNetworkMismatch && consecutiveTlsEof >= 3) {
        console.error(
          '[anvil] Stopping Base fork retries early: QuickNode Base unavailable and public RPCs tls-eof under Anvil.',
        )
        break
      }
      if (i < candidates.length - 1) {
        console.warn('[anvil] 尝试下一个 fork-url…')
      }
    }
  }

  console.error('❌ 所有 fork-url 均不可用。')
  if (lastError instanceof Error && lastError.message) {
    console.error('   最后一次错误:', lastError.message.split('\n')[0])
  }
  if (mode === 'base') {
    console.error(
      '   Base: 在 QuickNode 控制台为当前 endpoint 启用 Base / ChainPrism，或设置 ANVIL_FORK_URL_BASE。',
    )
    console.error(
      '   本机若仅 quiknode.pro 能过 Anvil TLS，未开通 Base 时公网 Base RPC 会连续 tls handshake eof。',
    )
  }
  console.error(
    mode === 'base'
      ? '   可设置 ANVIL_FORK_URL_BASE；Clash TUN 下建议 anvil.exe 走 DIRECT。'
      : '   可设置 ANVIL_FORK_URL，或检查代理/TLS（Clash TUN 下建议 anvil.exe 走 DIRECT）。',
  )
  process.exit(1)
}

startAnvilChild().catch((e) => {
  console.error('❌', e instanceof Error ? e.message : e)
  process.exit(1)
})
