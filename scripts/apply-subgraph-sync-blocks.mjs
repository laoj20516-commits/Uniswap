#!/usr/bin/env node
/**
 * 从 scripts/subgraph-sync-blocks.json 读取 mainnet/base 起始区块，写入各子图配置，实现统一「只同步最近 N 天」。
 *
 * 用法：在仓库根执行 node scripts/apply-subgraph-sync-blocks.mjs
 *       node scripts/apply-subgraph-sync-blocks.mjs --dry-run   # 仅打印将更新的文件，不写盘
 * 修改同步范围：只改 scripts/subgraph-sync-blocks.json 的 mainnet / base，再执行本脚本即可。
 *
 * 替换策略：仅替换「主网/Base 合理区块范围」内的 startBlock，不替换 0（如 V4 RewardsContract 占位）。
 * - mainnet：匹配 2[1-9][0-9]{6}（约 21M–29M），避免误伤 0 或其它链。
 * - base：匹配 4[2-9][0-9]{6}（约 42M–49M），避免误伤 startBlock: 0。
 *
 * 与现有脚本关系：
 * - deploy-all-subgraphs-local.mjs / .ps1 / .sh 在部署前会自动调用本脚本。
 * - generate-graph-node-config.mjs：生成 graph-node 的 RPC 配置，与子图 startBlock 无关。
 * - load-deploy-env.mjs：仅提供 Graph Node / IPFS URL，供部署脚本使用。
 */

import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const CONFIG_PATH = path.join(ROOT, 'scripts', 'subgraph-sync-blocks.json')

const argv = process.argv.slice(2)
const dryRun = argv.includes('--dry-run')

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
const mainnet = config.mainnet
const base = config.base
if (typeof mainnet !== 'number' || typeof base !== 'number') {
  console.error('subgraph-sync-blocks.json 需包含 number 类型的 mainnet 和 base')
  process.exit(1)
}

function replaceInFile(filePath, replacements, opts = {}) {
  const { dryRun: dr = dryRun } = opts
  const full = path.join(ROOT, filePath)
  if (!fs.existsSync(full)) {
    console.warn('Skip (missing):', filePath)
    return
  }
  let s = fs.readFileSync(full, 'utf8')
  let changed = false
  for (const [from, to] of replacements) {
    const before = s
    s = s.replace(from, to)
    if (s !== before) changed = true
  }
  if (changed) {
    if (dr) {
      console.log('[dry-run] Would update:', filePath)
    } else {
      fs.writeFileSync(full, s, 'utf8')
      console.log('Updated:', filePath)
    }
  }
}

const mainnetReplacements = [
  [/startBlock:\s*2[1-9][0-9]{6}/g, `startBlock: ${mainnet}`],
  [/startblock":\s*"2[1-9][0-9]{6}"/g, `startblock": "${mainnet}"`],
  [/"starting_block":\s*2[1-9][0-9]{6}/g, `"starting_block": ${mainnet}`],
  [/startBlock: 2[1-9][0-9]{6}\\n/g, `startBlock: ${mainnet}\\n`],
]

const baseReplacements = [
  [/startBlock:\s*4[2-9][0-9]{6}/g, `startBlock: ${base}`],
  [/"startBlock":\s*4[2-9][0-9]{6}/g, `"startBlock": ${base}`],
]

replaceInFile('packages/uniswap-v2-subgraph/v2-subgraph.yaml', mainnetReplacements)
replaceInFile('packages/uniswap-v2-subgraph/v2-tokens-subgraph.yaml', mainnetReplacements)
replaceInFile('packages/uniswap-v2-subgraph/config/ethereum/config.json', mainnetReplacements)

replaceInFile('packages/uniswap-v3-subgraph/subgraph.yaml', mainnetReplacements)
replaceInFile('packages/uniswap-v3-subgraph/v3-subgraph.yaml', mainnetReplacements)
replaceInFile('packages/uniswap-v3-subgraph/v3-tokens-subgraph.yaml', mainnetReplacements)
replaceInFile('packages/uniswap-v3-subgraph/config/ethereum/config.json', mainnetReplacements)

replaceInFile('packages/uniswap-v4-subgraph/subgraph.yaml', baseReplacements)
const v4NetworksPath = path.join(ROOT, 'packages/uniswap-v4-subgraph/networks.json')
if (fs.existsSync(v4NetworksPath)) {
  const j = JSON.parse(fs.readFileSync(v4NetworksPath, 'utf8'))
  let v4Changed = false
  if (j.base) {
    for (const k of ['PoolManager', 'PositionManager', 'ArrakisHookFactory', 'EulerSwapFactory']) {
      if (j.base[k] != null && j.base[k].startBlock !== base) {
        j.base[k].startBlock = base
        v4Changed = true
      }
    }
  }
  if (v4Changed) {
    if (dryRun) {
      console.log('[dry-run] Would update: packages/uniswap-v4-subgraph/networks.json (base)')
    } else {
      fs.writeFileSync(v4NetworksPath, JSON.stringify(j, null, 2) + '\n', 'utf8')
      console.log('Updated: packages/uniswap-v4-subgraph/networks.json (base)')
    }
  }
}

replaceInFile('packages/volume-subgraphs/subgraphs/volume/subgraph.yaml', mainnetReplacements)
replaceInFile('packages/volume-subgraphs/config/mainnet.json', mainnetReplacements)

replaceInFile('packages/volume-subgraphs/subgraphs/crvusd/subgraph.yaml', mainnetReplacements)
const crvNetworksPath = path.join(ROOT, 'packages/volume-subgraphs/subgraphs/crvusd/networks.json')
if (fs.existsSync(crvNetworksPath)) {
  const j = JSON.parse(fs.readFileSync(crvNetworksPath, 'utf8'))
  let crvChanged = false
  if (j.mainnet?.crvUSDControllerFactory && j.mainnet.crvUSDControllerFactory.startBlock !== mainnet) {
    j.mainnet.crvUSDControllerFactory.startBlock = mainnet
    crvChanged = true
  }
  if (crvChanged) {
    if (dryRun) {
      console.log('[dry-run] Would update: packages/volume-subgraphs/subgraphs/crvusd/networks.json')
    } else {
      fs.writeFileSync(crvNetworksPath, JSON.stringify(j, null, 2) + '\n', 'utf8')
      console.log('Updated: packages/volume-subgraphs/subgraphs/crvusd/networks.json')
    }
  }
}

if (dryRun) console.log('[dry-run] No files written.')
console.log('Done. mainnet=%s base=%s', mainnet, base)
