#!/usr/bin/env node
/**
 * 按「最近 N 天」滑动窗口更新 subgraph-sync-blocks.json，实现“只保留最近 N 天数据”的自动清理效果。
 *
 * Graph Node 不会按区块删除旧数据，只能通过「更新 startBlock + 清理旧部署 + 重新部署」实现：
 * 本脚本根据当前链头计算“N 天前”的区块号，写入 subgraph-sync-blocks.json；
 * 配合 --apply 与 --clean-deploy 即可先应用配置、再清理旧子图并重新部署，从而只保留最近 N 天。
 *
 * 用法：
 *   node scripts/update-subgraph-sync-window.mjs                    # 默认 3 天，仅更新 JSON
 *   node scripts/update-subgraph-sync-window.mjs --days=3 --apply     # 更新 JSON 并应用至各子图
 *   node scripts/update-subgraph-sync-window.mjs --days=3 --apply --clean-deploy  # 更新 + 应用 + 清理并重部署（推荐定时任务）
 *   node scripts/update-subgraph-sync-window.mjs --days=3 --clean-deploy           # 同上（--clean-deploy 会先应用配置）
 *   node scripts/update-subgraph-sync-window.mjs --clean-deploy                    # N 取默认（见下）
 *   node scripts/update-subgraph-sync-window.mjs --dry-run            # 仅打印将写入的区块号，不写文件
 *   node scripts/update-subgraph-sync-window.mjs --dry-run --no-fetch  # 不请求 RPC，仅打印当前 JSON 的 mainnet/base（网络不可用时）
 *
 * N 天默认值（未写 --days=N 时）：环境变量 SUBGRAPH_SYNC_WINDOW_DAYS > subgraph-sync-blocks.json 的 sync_window_days > 3。
 *
 * 环境：仅从 .env.defaults 读取 GRAPH_NODE_MAINNET_RPC_URL、GRAPH_NODE_BASE_RPC_URL（链头）；
 *       GRAPH_NODE_LOCAL_URL、IPFS_LOCAL_URL 会传给子进程（clean/deploy），便于定时任务使用。
 */

import path from 'node:path'
import fs from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const CONFIG_PATH = path.join(ROOT, 'scripts', 'subgraph-sync-blocks.json')

const MAINNET_BLOCKS_PER_DAY = 7200   // ~12s 出块
const BASE_BLOCKS_PER_DAY = 43200    // ~2s 出块

/** 仅从 .env.defaults 读取环境变量（不读 .env / .env.local） */
function readEnvFromDefaults(dir = ROOT) {
  const env = {}
  const file = path.join(dir, '.env.defaults')
  if (!fs.existsSync(file)) return env
  const raw = fs.readFileSync(file, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1).trim()
    if (key) env[key] = value
  }
  return env
}

const RPC_TIMEOUT_MS = 15_000

async function fetchBlockNumber(rpcUrl) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS)
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error))
    const hex = data.result
    if (hex == null) throw new Error('No result from eth_blockNumber')
    return parseInt(hex, 16)
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('RPC timeout after ' + RPC_TIMEOUT_MS / 1000 + 's')
    throw e
  } finally {
    clearTimeout(timeoutId)
  }
}

function parseArgv(argv) {
  let daysArg = null
  let apply = false
  let cleanDeploy = false
  let dryRun = false
  let noFetch = false
  for (const arg of argv) {
    if (arg.startsWith('--days=')) daysArg = Math.max(1, parseInt(arg.slice(7), 10) || 3)
    if (arg === '--apply') apply = true
    if (arg === '--clean-deploy') cleanDeploy = true
    if (arg === '--dry-run') dryRun = true
    if (arg === '--no-fetch') noFetch = true
  }
  return { daysArg, apply, cleanDeploy, dryRun, noFetch }
}

function getDefaultDays(env, configPath) {
  const fromEnv = env.SUBGRAPH_SYNC_WINDOW_DAYS != null ? parseInt(env.SUBGRAPH_SYNC_WINDOW_DAYS, 10) : NaN
  if (Number.isInteger(fromEnv) && fromEnv >= 1) return fromEnv
  if (configPath && fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'))
      const fromFile = cfg.sync_window_days != null ? parseInt(cfg.sync_window_days, 10) : NaN
      if (Number.isInteger(fromFile) && fromFile >= 1) return fromFile
    } catch (_) {}
  }
  return 3
}

async function main() {
  const argv = process.argv.slice(2)
  const { daysArg, apply, cleanDeploy, dryRun, noFetch } = parseArgv(argv)

  const env = { ...readEnvFromDefaults(ROOT), ...process.env }
  const days = daysArg != null ? daysArg : getDefaultDays(env, CONFIG_PATH)
  const mainnetRpc = env.GRAPH_NODE_MAINNET_RPC_URL || env.REACT_APP_ALCHEMY_ETHEREUM_RPC || 'https://eth.llamarpc.com'
  const baseRpc = env.GRAPH_NODE_BASE_RPC_URL || 'https://mainnet.base.org'

  if (noFetch && dryRun) {
    if (!fs.existsSync(CONFIG_PATH)) {
      console.error('No subgraph-sync-blocks.json found; cannot use --no-fetch without it.')
      process.exitCode = 1
      return
    }
    const cur = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    console.log('Current subgraph-sync-blocks.json (no RPC fetch): mainnet=%s base=%s', cur.mainnet ?? '?', cur.base ?? '?')
    console.log('To recompute from chain, run without --no-fetch (ensure network/proxy allows RPC).')
    return
  }
  if (noFetch) {
    console.error('--no-fetch 仅在与 --dry-run 一起使用时有效；不请求 RPC 无法更新区块号。')
    process.exitCode = 1
    return
  }

  console.log('Fetching latest block numbers (mainnet, base)...')
  let latestMainnet, latestBase
  try {
    latestMainnet = await fetchBlockNumber(mainnetRpc)
  } catch (e) {
    const msg = e?.message || String(e)
    const cause = e?.cause ? ` (${e.cause.message || e.cause})` : ''
    console.error('Mainnet RPC error:', msg + cause)
    console.error('  URL (masked):', mainnetRpc.replace(/\/[^/]+$/, '/***'))
    console.error('  Tip: 检查网络/代理、.env.defaults 中的 GRAPH_NODE_MAINNET_RPC_URL，或使用 --no-fetch 仅用当前 JSON 做 dry-run')
    process.exitCode = 1
    return
  }
  try {
    latestBase = await fetchBlockNumber(baseRpc)
  } catch (e) {
    const msg = e?.message || String(e)
    const cause = e?.cause ? ` (${e.cause.message || e.cause})` : ''
    console.error('Base RPC error:', msg + cause)
    console.error('  URL (masked):', baseRpc.replace(/\/[^/]+$/, '/***'))
    console.error('  Tip: 检查网络/代理、.env.defaults 中的 GRAPH_NODE_BASE_RPC_URL，或使用 --no-fetch 仅用当前 JSON 做 dry-run')
    process.exitCode = 1
    return
  }

  const mainnetStart = Math.max(0, latestMainnet - days * MAINNET_BLOCKS_PER_DAY)
  const baseStart = Math.max(0, latestBase - days * BASE_BLOCKS_PER_DAY)

  console.log('Latest mainnet:', latestMainnet, '→ startBlock (last', days, 'days):', mainnetStart)
  console.log('Latest base:  ', latestBase, '→ startBlock (last', days, 'days):', baseStart)

  if (dryRun) {
    console.log('\n[--dry-run] Would write subgraph-sync-blocks.json: mainnet=%s base=%s', mainnetStart, baseStart)
    process.exitCode = 0
    return
  }

  const existing = fs.existsSync(CONFIG_PATH)
    ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    : {}
  const next = {
    ...existing,
    mainnet: mainnetStart,
    base: baseStart,
    sync_window_days: existing.sync_window_days != null ? existing.sync_window_days : days,
    _comment_mainnet: existing._comment_mainnet || 'Ethereum mainnet: index from this block (~N days). Run update-subgraph-sync-window.mjs to slide window.',
    _comment_base: existing._comment_base || 'Base: index from this block (~N days).',
  }

  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8')
  } catch (e) {
    console.error('Failed to write', CONFIG_PATH, e.message)
    process.exitCode = 1
    return
  }
  console.log('Written:', CONFIG_PATH)

  const deployArgs = []
  const graphUrl = env.GRAPH_NODE_LOCAL_URL || env.GRAPH_NODE_URL
  const ipfsUrlEnv = env.IPFS_LOCAL_URL || env.IPFS_URL
  if (graphUrl) deployArgs.push(`--graph-node-url=${graphUrl}`)
  if (ipfsUrlEnv) deployArgs.push(`--ipfs-url=${ipfsUrlEnv}`)
  const deployArgsStr = deployArgs.length ? ' ' + deployArgs.join(' ') : ''

  const doApply = apply || cleanDeploy
  if (doApply) {
    console.log('\nApplying sync blocks to subgraph configs...')
    execSync(`node "${path.join(__dirname, 'apply-subgraph-sync-blocks.mjs')}"`, { cwd: ROOT, stdio: 'inherit' })
  }

  if (cleanDeploy) {
    console.log('\nCleaning previous deployments and redeploying (only last', days, 'days will be indexed)...')
    try {
      execSync(`node "${path.join(__dirname, 'clean-subgraph-deployments.mjs')}" --yes${deployArgsStr}`, { cwd: ROOT, stdio: 'inherit' })
    } catch (e) {
      console.error('\nClean failed (Graph Node admin API unreachable?). Deploy skipped.')
      process.exitCode = 1
      return
    }
    execSync(`node "${path.join(__dirname, 'deploy-all-subgraphs-local.mjs')}"${deployArgsStr}`, { cwd: ROOT, stdio: 'inherit' })
  }

  if (!doApply) {
    console.log('\nNext: node scripts/apply-subgraph-sync-blocks.mjs  (or re-run with --apply [--clean-deploy])')
  }
}

main()
