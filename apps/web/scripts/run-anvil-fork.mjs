#!/usr/bin/env node
/**
 * 启动 Anvil 分叉链（Windows 可用）。
 * 用法: `node scripts/run-anvil-fork.mjs [mainnet|base] [--pinned] [--pinned-json=<path>]`
 *
 * Fork URL 解析顺序（**与** `packages/smart-order-router/scripts/run-integ-shards.mjs` **的 env 三键顺序不同**）：
 * **mainnet（默认）**：`ANVIL_FORK_URL` → **QuickNode**（`REACT_APP_QUICKNODE_*` 可拼出 URL 时）→ `ETH_RPC_URL` → `MAINNET_RPC_URL`。
 *   这样 `.env.defaults` 里 MAINNET 指向 Infura 时，只要配了 QuickNode，分叉仍走 QuickNode，避免 Infura 超时/429（应用层 RPC 仍按 `rpcConfig` 等原顺序）。
 * **mainnet（`ANVIL_PREFER_ENV_RPC_FOR_FORK=true`）**：`ANVIL_FORK_URL` → `ETH_RPC_URL` → `MAINNET_RPC_URL` → QuickNode。
 *   用于本机 `anvil` 子进程对 `quiknode.pro` TLS 失败（流量常不经 Clash TUN / 与浏览器路径不同）时先走 Infura 等 `.env` RPC。
 * **base（默认）**：`ANVIL_FORK_URL` → **QuickNode** → `BASE_RPC_URL` → `GRAPH_NODE_BASE_RPC_URL` → `REACT_APP_RPC_URL_8453`。
 * **base（`ANVIL_PREFER_ENV_RPC_FOR_FORK=true`）**：`ANVIL_FORK_URL` → 上述 Base env 链 → QuickNode。
 * integ 脚本只读 `process.env`；本脚本通过 `envKey()` 对每项优先 `process.env`、再合并仓库根 `.env.defaults`（Playwright / 本地无需先 export）。
 *
 * Infura 429：分叉 RPC 量大，免费档易 `Too Many Requests`；可设 `ANVIL_FORK_URL` 换提供商或依赖 QuickNode 回退。
 * `~/.foundry/cache/rpc/... storage.json` NotFound 首次分叉属正常 WARN。
 *
 * 其它环境变量：
 * - UNISWAP_MONOREPO_ROOT — 仓库根（含 .env.defaults）；Playwright globalSetup 会注入，手动跑脚本可不设（用脚本路径推导）
 * - ANVIL_FORK_BLOCK_NUMBER — 传给 `anvil --fork-block-number`（与测试分层、fixture 约定见 apps/web/src/test-fixtures/chain/README.md）
 * - ANVIL_PINNED_BLOCKS_JSON — 可选；与 `--pinned` / `--pinned-json=` 联用时指定 JSON 路径（绝对或相对 cwd）
 * - ANVIL_PATH — anvil 可执行文件路径（未设置则在 PATH / ~/.foundry/bin 查找）
 * - ANVIL_PORT — 监听端口（默认 mainnet 8545、base 8546）。若修改，请同步设置 `REACT_APP_LOCAL_ANVIL_RPC_1` / `REACT_APP_LOCAL_ANVIL_RPC_8453` 指向 `http://127.0.0.1:<端口>`。
 * - ANVIL_PREFER_ENV_RPC_FOR_FORK — 为 `1`/`true` 时分叉优先 `ETH_RPC_URL`/`MAINNET_RPC_URL`（或 Base 等价 env），QuickNode 置后（见上文顺序）。
 *
 * CLI 额外参数（与 mainnet|base 任意顺序）：
 * - `--pinned` — 从 `pinned-blocks.local.json`（若存在）否则 `pinned-blocks.json` 否则 `pinned-blocks.example.json` 读取当前模式的 `forkBlockNumber`
 * - `--pinned-json=<path>` — 同上但强制使用该文件（可单独出现，隐含启用 pinned）
 * - RUST_LOG — 若已设置则沿用（Foundry/Alloy 日志级别）
 * - ANVIL_RUST_LOG — 仅当未设置 RUST_LOG 时写入子进程。默认 `warn,foundry_fork_db=error`：
 *   全局 warn（避免 alloy/http DEBUG 刷屏），并把 `foundry_fork_db` 提到 error，屏蔽首次分叉时
 *   「Failed to read cache file … NotFound」类无害 WARN（磁盘尚无 `~/.foundry/cache/rpc/.../storage.json`）。
 *   需要含 fork-db 的详细日志：`ANVIL_RUST_LOG=debug` 或 `RUST_LOG=debug`
 *
 * 说明：Anvil 退出时可能出现的 `GoAway { error_code: NO_ERROR }` 是 HTTP/2 正常关闭，不是故障。
 */

import { readFileSync, existsSync } from 'fs'
import { join, resolve, dirname, isAbsolute } from 'path'
import { fileURLToPath } from 'url'
import { spawn, spawnSync } from 'child_process'
import net from 'node:net'
import { getRepoRootDir } from './utils/repoPaths.mjs'

/** Default RUST_LOG for anvil child when parent does not set RUST_LOG (see file header). */
const DEFAULT_ANVIL_RUST_LOG = 'warn,foundry_fork_db=error'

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

const fileEnv = parseDotEnvFile(defaultsPath)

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
 * Anvil 分叉专用：QuickNode 优先于 Infura 等 MAINNET/ETH，减轻超时与 429（见文件头注释）。
 * @returns {string | null}
 */
function resolveForkUrl() {
  const explicit = envKey('ANVIL_FORK_URL')
  if (explicit) return explicit

  const quickNode = buildQuickNodeForkUrl()
  const preferEnvRpc = envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK')

  if (mode === 'mainnet') {
    if (preferEnvRpc) {
      const eth = envKey('ETH_RPC_URL')
      if (eth) return eth
      const mainnetRpc = envKey('MAINNET_RPC_URL')
      if (mainnetRpc) return mainnetRpc
      if (quickNode) return quickNode
      return null
    }
    if (quickNode) return quickNode
    const eth = envKey('ETH_RPC_URL')
    if (eth) return eth
    const mainnetRpc = envKey('MAINNET_RPC_URL')
    if (mainnetRpc) return mainnetRpc
    return null
  }

  if (preferEnvRpc) {
    const base =
      envKey('BASE_RPC_URL') ||
      envKey('GRAPH_NODE_BASE_RPC_URL') ||
      envKey('REACT_APP_RPC_URL_8453')
    if (base) return base
    if (quickNode) return quickNode
    return null
  }
  if (quickNode) return quickNode
  const base =
    envKey('BASE_RPC_URL') ||
    envKey('GRAPH_NODE_BASE_RPC_URL') ||
    envKey('REACT_APP_RPC_URL_8453')
  if (base) return base
  return null
}

const forkUrl = resolveForkUrl()

if (!forkUrl) {
  console.error('❌ 未配置分叉 RPC。任选其一：')
  console.error('   - 设置 ANVIL_FORK_URL')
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

const args = ['--fork-url', forkUrl, '--port', listenPort]

let blockNum = envKey('ANVIL_FORK_BLOCK_NUMBER')
let pinnedBlocksSourcePath = ''
if (!blockNum && forkCli.usePinnedJson) {
  pinnedBlocksSourcePath = resolvePinnedBlocksJsonPath(forkCli.pinnedJsonExplicit)
  blockNum = readForkBlockFromPinnedJson(mode, pinnedBlocksSourcePath)
} else if (blockNum && forkCli.usePinnedJson) {
  console.log('[anvil] 已设置 ANVIL_FORK_BLOCK_NUMBER，优先于 --pinned')
}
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
if (envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK') && !envKey('ANVIL_FORK_URL')) {
  console.log(
    '[anvil] ANVIL_PREFER_ENV_RPC_FOR_FORK：分叉优先 ETH_RPC_URL / MAINNET_RPC_URL（或 Base 等价），QuickNode 置后',
  )
}
if (/infura\.io/i.test(forkUrl)) {
  const infuraHint = envTruthy('ANVIL_PREFER_ENV_RPC_FOR_FORK')
    ? '若需分叉仍优先 QuickNode，设 ANVIL_PREFER_ENV_RPC_FOR_FORK=false（或设 ANVIL_FORK_URL）。'
    : '可设 ANVIL_FORK_URL 换提供商；或在未设置 ETH_RPC_URL/MAINNET_RPC_URL 时用 QuickNode 回退。'
  console.warn(`[anvil] fork-url 指向 Infura：分叉会产生大量 RPC，易触发 429。${infuraHint}`)
}
console.log('[anvil] fork-url:', forkUrlRedacted)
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
}

startAnvilChild().catch((e) => {
  console.error('❌', e instanceof Error ? e.message : e)
  process.exit(1)
})
