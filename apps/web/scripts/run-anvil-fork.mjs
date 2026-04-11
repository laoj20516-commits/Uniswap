#!/usr/bin/env node
/**
 * 启动 Anvil 分叉链（Windows 可用）。用法: node scripts/run-anvil-fork.mjs mainnet | base
 *
 * Fork URL 解析顺序 — **mainnet** 与 `packages/smart-order-router/scripts/run-integ-shards.mjs`
 * 中 `resolveForkUrl()`（约 59–64 行）一致：
 *   1. ANVIL_FORK_URL
 *   2. ETH_RPC_URL
 *   3. MAINNET_RPC_URL
 * integ 脚本只读 `process.env`；本脚本通过 `envKey()` 对每项优先 `process.env`、再合并仓库根 `.env.defaults`（Playwright / 本地无需先 export）。
 * 上述三项皆空时，再用本仓库的 QuickNode（REACT_APP_QUICKNODE_*）拼 URL（integ 无此步，属 interface 扩展）。
 *
 * **base** 模式（integ 未定义）：ANVIL_FORK_URL → BASE_RPC_URL → REACT_APP_RPC_URL_8453 → GRAPH_NODE_BASE_RPC_URL → QuickNode。
 *
 * Infura 429：分叉 RPC 量大，免费档易 `Too Many Requests`；可设 `ANVIL_FORK_URL` 换提供商或依赖 QuickNode 回退。
 * `~/.foundry/cache/rpc/... storage.json` NotFound 首次分叉属正常 WARN。
 *
 * 其它环境变量：
 * - UNISWAP_MONOREPO_ROOT — 仓库根（含 .env.defaults）；Playwright globalSetup 会注入，手动跑脚本可不设（用脚本路径推导）
 * - ANVIL_FORK_BLOCK_NUMBER — 传给 `anvil --fork-block-number`
 * - ANVIL_PATH — anvil 可执行文件路径（未设置则在 PATH / ~/.foundry/bin 查找）
 * - RUST_LOG — 若已设置则沿用（Foundry/Alloy 日志级别）
 * - ANVIL_RUST_LOG — 仅当未设置 RUST_LOG 时写入子进程。默认 `warn,foundry_fork_db=error`：
 *   全局 warn（避免 alloy/http DEBUG 刷屏），并把 `foundry_fork_db` 提到 error，屏蔽首次分叉时
 *   「Failed to read cache file … NotFound」类无害 WARN（磁盘尚无 `~/.foundry/cache/rpc/.../storage.json`）。
 *   需要含 fork-db 的详细日志：`ANVIL_RUST_LOG=debug` 或 `RUST_LOG=debug`
 *
 * 说明：Anvil 退出时可能出现的 `GoAway { error_code: NO_ERROR }` 是 HTTP/2 正常关闭，不是故障。
 */

import { readFileSync, existsSync } from 'fs'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { spawn, spawnSync } from 'child_process'
import { getRepoRootDir } from './utils/repoPaths.mjs'

/** Default RUST_LOG for anvil child when parent does not set RUST_LOG (see file header). */
const DEFAULT_ANVIL_RUST_LOG = 'warn,foundry_fork_db=error'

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

const fileEnv = parseDotEnvFile(defaultsPath)

function envKey(...keys) {
  for (const k of keys) {
    const v = process.env[k] ?? fileEnv[k]
    if (v != null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

const mode = process.argv[2] === 'base' ? 'base' : 'mainnet'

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
 * Mainnet 与 `run-integ-shards.mjs` 的 `resolveForkUrl` 顺序一致；最后回退 QuickNode（仅本脚本）。
 * @returns {string | null}
 */
function resolveForkUrl() {
  const explicit = envKey('ANVIL_FORK_URL')
  if (explicit) return explicit

  if (mode === 'mainnet') {
    const eth = envKey('ETH_RPC_URL')
    if (eth) return eth
    const mainnetRpc = envKey('MAINNET_RPC_URL')
    if (mainnetRpc) return mainnetRpc
    return buildQuickNodeForkUrl()
  }

  const base =
    envKey('BASE_RPC_URL') ||
    envKey('REACT_APP_RPC_URL_8453') ||
    envKey('GRAPH_NODE_BASE_RPC_URL')
  if (base) return base
  return buildQuickNodeForkUrl()
}

const forkUrl = resolveForkUrl()

if (!forkUrl) {
  console.error('❌ 未配置分叉 RPC。任选其一：')
  console.error('   - 设置 ANVIL_FORK_URL')
  if (mode === 'base') {
    console.error('   - 或 BASE_RPC_URL / REACT_APP_RPC_URL_8453')
  } else {
    console.error('   - 或 ETH_RPC_URL / MAINNET_RPC_URL')
  }
  console.error('   - 或在 .env.defaults 中配置 REACT_APP_QUICKNODE_ENDPOINT_NAME 与 TOKEN')
  console.error(`   [debug] repoRoot=${repoRoot}`)
  console.error(`   [debug] .env.defaults exists=${existsSync(defaultsPath)} path=${defaultsPath}`)
  process.exit(1)
}

const tokenForLog =
  envKey('REACT_APP_QUICKNODE_ENDPOINT_TOKEN', 'QUICKNODE_ENDPOINT_TOKEN') ||
  ''
const forkUrlRedacted = tokenForLog
  ? forkUrl.split(tokenForLog).join('***')
  : forkUrl.replace(/\/([a-f0-9]{20,})\/?/gi, '/***')

const args = ['--fork-url', forkUrl]
if (mode === 'base') args.push('--port', '8546')

const blockNum = envKey('ANVIL_FORK_BLOCK_NUMBER')
if (blockNum) {
  args.push('--fork-block-number', blockNum)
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
if (childEnv.RUST_LOG === undefined || childEnv.RUST_LOG === '') {
  childEnv.RUST_LOG = envKey('ANVIL_RUST_LOG') || DEFAULT_ANVIL_RUST_LOG
}

console.log('[anvil] 模式:', mode)
if (existsSync(defaultsPath)) {
  console.log('[anvil] 已合并仓库根目录 .env.defaults（shell 环境变量优先）')
}
if (/infura\.io/i.test(forkUrl)) {
  console.warn(
    '[anvil] fork-url 指向 Infura：分叉会产生大量 RPC，易触发 429。可设 ANVIL_FORK_URL 换提供商；或在未设置 ETH_RPC_URL/MAINNET_RPC_URL 时用 QuickNode 回退。',
  )
}
console.log('[anvil] fork-url:', forkUrlRedacted)
if (blockNum) console.log('[anvil] fork-block-number:', blockNum)
console.log('[anvil] 可执行文件:', anvilBin)
console.log(
  `[anvil] RUST_LOG=${childEnv.RUST_LOG} （调试: RUST_LOG=debug 或 ANVIL_RUST_LOG=debug）`,
)
console.log('[anvil] 启动… (Ctrl+C 退出)\n')

const child = spawn(anvilBin, args, {
  stdio: 'inherit',
  env: childEnv,
  shell: true,
})

child.on('error', (err) => {
  console.error('❌ 启动 anvil 失败:', err.message)
  console.error('   请确认已安装 Foundry (anvil): https://book.getfoundry.sh/getting-started/installation')
  console.error('   或设置 ANVIL_PATH 指向 anvil 可执行文件')
  process.exit(1)
})

child.on('exit', (code) => {
  process.exit(code ?? 0)
})
