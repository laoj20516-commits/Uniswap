#!/usr/bin/env node
/**
 * Deploy all subgraphs to local Graph Node (postgres + ipfs + graph-node).
 * Same logic as deploy-all-subgraphs-local.ps1 / deploy-all-subgraphs-local.sh.
 *
 * Prereq: .\start-redis-ipfs.ps1 -GraphNode (or docker compose up -d postgres ipfs graph-node).
 * 同步范围：部署前会执行 scripts/apply-subgraph-sync-blocks.mjs，将 subgraph-sync-blocks.json 写入各子图。
 *
 * Usage: node scripts/deploy-all-subgraphs-local.mjs
 *        (Windows PowerShell 必须用 node 调用，例如: node scripts\deploy-all-subgraphs-local.mjs；直接 .\scripts\... 可能无输出)
 *        node scripts/deploy-all-subgraphs-local.mjs --skip-v2
 *        node scripts/deploy-all-subgraphs-local.mjs --skip-v4 --skip-volume
 *        node scripts/deploy-all-subgraphs-local.mjs --skip-v2 --skip-v3 --skip-v4   # only Volume + crvUSD
 *
 * Options: --skip-v2, --skip-v3, --skip-v4, --skip-volume
 *          --clean-first（部署前先清理本仓库 5 个子图旧部署，适合生产/重同步）
 *          --graph-node-url=URL  --ipfs-url=URL（也可用环境文件，见下方）
 *
 * Graph Node / IPFS 地址：优先从仓库根目录环境文件读取（.env.defaults / .env / .env.local），
 * 变量名 GRAPH_NODE_LOCAL_URL、IPFS_LOCAL_URL（或 GRAPH_NODE_URL、IPFS_URL）；命令行可覆盖。
 */

import path from 'node:path'
import fs from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { getDeployUrls } from './load-deploy-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')

const argv = process.argv.slice(2)
const skipV2 = argv.includes('--skip-v2')
const skipV3 = argv.includes('--skip-v3')
const skipV4 = argv.includes('--skip-v4')
const skipVolume = argv.includes('--skip-volume')
const cleanFirst = argv.includes('--clean-first')
const { graphNodeUrl, ipfsUrl, adminUrl } = getDeployUrls(REPO_ROOT, argv)
const isWin = process.platform === 'win32'
const graphBin = isWin
  ? path.join(REPO_ROOT, 'node_modules', '.bin', 'graph.cmd')
  : path.join(REPO_ROOT, 'node_modules', '.bin', 'graph')
const graphExe = fs.existsSync(graphBin) ? graphBin : 'graph'
// PowerShell 完整路径，与 .ps1 一致通过 deploy.ps1 部署 V3（避免 PATH 无 powershell）
const psExe = isWin
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : null

function run(cmd, cwd = REPO_ROOT, allowFail = false) {
  try {
    execSync(cmd, { cwd, stdio: 'inherit', shell: true })
  } catch (e) {
    if (!allowFail) throw e
  }
}

function step(msg) {
  console.log('\n=== ' + msg + ' ===')
}
function ok(msg) {
  console.log('  [OK] ' + msg)
}
function warn(msg) {
  console.log('  [WARN] ' + msg)
}

console.log('')
console.log('Graph Node (query): ' + graphNodeUrl)
console.log('Graph Node (admin): ' + adminUrl)
console.log('IPFS:               ' + ipfsUrl)
if (cleanFirst) console.log('Clean before deploy:  yes (--clean-first)')
console.log('')

// ---------- 0a. 可选：先清理旧子图部署（生产推荐，避免旧版本残留）----------
if (cleanFirst) {
  step('0a/6 Clean previous subgraph deployments')
  run(`node "${path.join(__dirname, 'clean-subgraph-deployments.mjs')}" --yes --graph-node-url=${graphNodeUrl}`, REPO_ROOT, true)
  ok('clean completed (or skipped if admin unreachable)')
}

// ---------- 0. 应用统一同步区块配置（与 .ps1 一致）----------
step(cleanFirst ? '1/6 Apply unified sync block config' : '0/5 Apply unified sync block config')
run(`node "${path.join(__dirname, 'apply-subgraph-sync-blocks.mjs')}"`, REPO_ROOT)
ok('subgraph-sync-blocks.json applied')

const stepDenom = cleanFirst ? 6 : 5
const s1 = cleanFirst ? 2 : 1

// ---------- 1. V3（与 .ps1 一致：Windows 用 deploy.ps1，否则用 graph 命令）----------
if (!skipV3) {
  step(`${s1}/${stepDenom} Uniswap V3 subgraph`)
  const v3Dir = path.join(REPO_ROOT, 'packages', 'uniswap-v3-subgraph')
  const deployPs1 = path.join(v3Dir, 'deploy.ps1')
  if (isWin && psExe && fs.existsSync(psExe) && fs.existsSync(deployPs1)) {
    run(`"${psExe}" -NoProfile -ExecutionPolicy Bypass -File "${deployPs1}" -GraphNodeUrl "${graphNodeUrl}" -GraphNodeAdminUrl "${adminUrl}" -IpfsUrl "${ipfsUrl}"`, v3Dir)
  } else {
    run('yarn codegen', v3Dir)
    run(`${graphExe} build`, v3Dir)
    run(`${graphExe} create uniswap/uniswap-v3 --node ${adminUrl}`, v3Dir, true)
    run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 uniswap/uniswap-v3`, v3Dir)
  }
  ok(graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v3')
} else {
  warn('Skipping V3 (--skip-v3)')
}

// ---------- 2. V2 ----------
if (!skipV2) {
  step(`${s1 + 1}/${stepDenom} Uniswap V2 subgraph`)
  const v2Dir = path.join(REPO_ROOT, 'packages', 'uniswap-v2-subgraph')
  run('yarn build', v2Dir)
  run(`${graphExe} codegen v2-subgraph.yaml`, v2Dir)
  run(`${graphExe} build v2-subgraph.yaml`, v2Dir)
  run(`${graphExe} create uniswap/uniswap-v2 --node ${adminUrl}`, v2Dir, true)
  run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 uniswap/uniswap-v2 v2-subgraph.yaml`, v2Dir)
  ok(graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v2')
} else {
  warn('Skipping V2 (--skip-v2)')
}

// ---------- 3. V4 ----------
if (!skipV4) {
  step(`${s1 + 2}/${stepDenom} Uniswap V4 subgraph (network: base)`)
  const v4Dir = path.join(REPO_ROOT, 'packages', 'uniswap-v4-subgraph')
  run('yarn codegen', v4Dir)
  run(`${graphExe} build`, v4Dir)
  run(`${graphExe} create uniswap/uniswap-v4 --node ${adminUrl}`, v4Dir, true)
  run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 uniswap/uniswap-v4 subgraph.yaml`, v4Dir)
  ok(graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v4')
} else {
  warn('Skipping V4 (--skip-v4)')
}

// ---------- 4. Volume (volume/volume-mainnet) ----------
if (!skipVolume) {
  step(`${s1 + 3}/${stepDenom} Volume subgraph (volume/volume-mainnet)`)
  const volSub = path.join(REPO_ROOT, 'packages', 'volume-subgraphs')
  const volVolume = path.join(volSub, 'subgraphs', 'volume')
  run('yarn exec mustache config/mainnet.json subgraphs/volume/subgraph.template.yaml > subgraphs/volume/subgraph.yaml', volSub)
  run('yarn exec mustache config/mainnet.json subgraphs/volume/src/mapping.template.ts > subgraphs/volume/src/mapping.ts', volSub)
  run('yarn exec mustache config/mainnet.json subgraphs/volume/src/services/rebase/rebase.template.ts > subgraphs/volume/src/services/rebase/rebase.ts', volSub)
  run(`${graphExe} codegen`, volVolume)
  run(`${graphExe} build`, volVolume)
  run(`${graphExe} create volume/volume-mainnet --node ${adminUrl}`, volVolume, true)
  run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 volume/volume-mainnet subgraph.yaml`, volVolume)
  ok(graphNodeUrl + '/subgraphs/name/volume/volume-mainnet')
} else {
  warn('Skipping Volume (--skip-volume)')
}

// ---------- 5. crvUSD (volume/crvusd-mainnet) ----------
if (!skipVolume) {
  step(`${s1 + 4}/${stepDenom} crvUSD subgraph (volume/crvusd-mainnet)`)
  const volCrvusd = path.join(REPO_ROOT, 'packages', 'volume-subgraphs', 'subgraphs', 'crvusd')
  run(`${graphExe} codegen`, volCrvusd)
  run(`${graphExe} build`, volCrvusd)
  run(`${graphExe} create volume/crvusd-mainnet --node ${adminUrl}`, volCrvusd, true)
  run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 volume/crvusd-mainnet subgraph.yaml`, volCrvusd)
  ok(graphNodeUrl + '/subgraphs/name/volume/crvusd-mainnet')
}

console.log('')
console.log('Done. Query endpoints:')
console.log('  V3:    ' + graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v3')
if (!skipV2) console.log('  V2:    ' + graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v2')
if (!skipV4) console.log('  V4:    ' + graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v4')
if (!skipVolume) {
  console.log('  Volume: ' + graphNodeUrl + '/subgraphs/name/volume/volume-mainnet')
  console.log('  crvUSD: ' + graphNodeUrl + '/subgraphs/name/volume/crvusd-mainnet')
}
console.log('')
