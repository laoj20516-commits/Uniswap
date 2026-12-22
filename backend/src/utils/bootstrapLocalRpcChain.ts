/**
 * 可选：在完整后端（index.ts）启动时顺带拉起本地 Anvil 分叉 + 轻量 `rpcStubServer`（仅 POST /api/rpc）。
 *
 * - 由 `AUTO_START_LOCAL_RPC_CHAIN=1` 或 `true` 开启（见根目录 `.env.defaults`）。
 * - **幂等**：若 `127.0.0.1:<ANVIL_PORT>` 已响应 `eth_chainId`，则不再起 Anvil；若 `RPC_STUB` health 已 OK 则不再起 stub。
 * - 子进程在 `setupGracefulShutdown` 中随主进程退出而 `kill`（避免 Windows 下残留）。
 *
 * 仍可直接使用：`yarn workspace backend dev:rpc-stub:anvil` 与 `node apps/web/scripts/run-anvil-fork.mjs mainnet --pinned` 手工启动（与本模块二选一即可）。
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from './runtimePaths.js'
import { getLogger } from './logger.js'

const log = getLogger()

let anvilChild: ChildProcess | null = null
let anvilBaseChild: ChildProcess | null = null
let rpcStubChild: ChildProcess | null = null

export function parsePort(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export async function ethChainIdResponds(anvilPort: number, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`http://127.0.0.1:${anvilPort}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: controller.signal,
    })
    const j = (await res.json()) as { result?: string }
    return typeof j?.result === 'string' && j.result.startsWith('0x')
  } catch {
    return false
  } finally {
    clearTimeout(t)
  }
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

async function ensureAnvilChainUp(options: {
  repoRoot: string
  anvilScript: string
  chain: 'mainnet' | 'base'
  port: number
  childRef: 'mainnet' | 'base'
}): Promise<void> {
  const { repoRoot, anvilScript, chain, port, childRef } = options
  const already = await ethChainIdResponds(port, 2000)
  if (already) {
    log.info('[bootstrap-local-rpc] Anvil already responding; skip spawn', { chain, anvilPort: port })
    return
  }

  log.info(`[bootstrap-local-rpc] Starting Anvil (${chain}, run-anvil-fork.mjs ${chain} --pinned)…`, { anvilPort: port })
  const env = {
    ...process.env,
    UNISWAP_MONOREPO_ROOT: repoRoot,
    ANVIL_PORT: String(port),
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
    log.warn('[bootstrap-local-rpc] Anvil exited', { chain, code, signal })
    if (childRef === 'mainnet') {
      anvilChild = null
    } else {
      anvilBaseChild = null
    }
  })

  const up = await waitForAnvil(port, 90_000)
  if (!up) {
    log.warn('[bootstrap-local-rpc] Anvil did not become ready in time; rpc-stub may still work against public RPC', {
      chain,
      anvilPort: port,
    })
  } else {
    log.info(`[bootstrap-local-rpc] Anvil is ready: chain=${chain}`, { chain, anvilPort: port })
  }
}

export async function rpcStubHealthy(stubPort: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${stubPort}/health`, {
      signal: AbortSignal.timeout(2000),
    })
    if (!res.ok) {
      return false
    }
    const j = (await res.json()) as { ok?: boolean; service?: string }
    return j?.ok === true && (j?.service === 'rpc-stub' || j?.service === undefined)
  } catch {
    return false
  }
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

/**
 * 若 `AUTO_START_LOCAL_RPC_CHAIN` 为真，则尝试启动 Anvil（mainnet 分叉）与 `rpcStubServer`。
 * 失败时打 warn，不阻塞主 HTTP 服务启动。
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
  const anvilScript = resolveRunAnvilScript(repoRoot)

  if (!existsSync(anvilScript)) {
    log.warn('[bootstrap-local-rpc] run-anvil-fork.mjs not found; skip Anvil', { anvilScript })
  } else {
    await ensureAnvilChainUp({
      repoRoot,
      anvilScript,
      chain: 'mainnet',
      port: anvilMainnetPort,
      childRef: 'mainnet',
    })
    await ensureAnvilChainUp({
      repoRoot,
      anvilScript,
      chain: 'base',
      port: anvilBasePort,
      childRef: 'base',
    })
  }

  const stubOk = await rpcStubHealthy(stubPort)
  if (stubOk) {
    log.info('[bootstrap-local-rpc] RPC stub already healthy; skip spawn', { stubPort })
    return
  }

  const backendDir = resolveBackendDir(repoRoot)
  log.info('[bootstrap-local-rpc] Starting rpc-stub (POST /api/rpc only)…', { stubPort })

  const stubEnv = {
    ...process.env,
    RPC_STUB_PORT: String(stubPort),
    BACKEND_PORT: String(stubPort),
    REACT_APP_LOCAL_ANVIL_FORK: 'true',
  }

  rpcStubChild = spawn('yarn', ['exec', 'tsx', 'src/rpcStubServer.ts'], {
    cwd: backendDir,
    env: stubEnv,
    stdio: 'inherit',
    shell: true,
  })
  rpcStubChild.on('error', (err) => {
    log.warn('[bootstrap-local-rpc] rpc-stub spawn failed', { message: err.message })
  })
  rpcStubChild.on('exit', (code, signal) => {
    log.warn('[bootstrap-local-rpc] rpc-stub exited', { code, signal })
    rpcStubChild = null
  })

  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (await rpcStubHealthy(stubPort)) {
      log.info('[bootstrap-local-rpc] rpc-stub is ready', {
        stubPort,
        hint: `Point browser /api/rpc via REACT_APP_DEV_RPC_STUB_URL=http://127.0.0.1:${stubPort} or setupProxy`,
      })
      return
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  log.warn('[bootstrap-local-rpc] rpc-stub did not pass /health in time', { stubPort })
}

export async function shutdownBootstrapLocalRpcChildren(): Promise<void> {
  const killChild = (child: ChildProcess | null, label: string): void => {
    if (!child || child.killed) {
      return
    }
    try {
      if (process.platform === 'win32') {
        child.kill()
      } else {
        child.kill('SIGTERM')
      }
    } catch (e) {
      log.warn(`[bootstrap-local-rpc] ${label} kill`, { error: e instanceof Error ? e.message : String(e) })
    }
  }
  killChild(rpcStubChild, 'rpc-stub')
  killChild(anvilChild, 'anvil-mainnet')
  killChild(anvilBaseChild, 'anvil-base')
  rpcStubChild = null
  anvilChild = null
  anvilBaseChild = null
}

