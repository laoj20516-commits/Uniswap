#!/usr/bin/env node
/**
 * Deploy Uniswap V4 subgraph (network: base) to local Graph Node.
 * Run from repo root: node packages/uniswap-v4-subgraph/deploy-local.mjs
 * Or from this package: node deploy-local.mjs
 *
 * Requires graph-node to have base chain configured (e.g. docker config.toml).
 *
 * Graph Node / IPFS 地址：优先从仓库根目录环境文件读取（.env.defaults / .env / .env.local），
 * 变量名 GRAPH_NODE_LOCAL_URL、IPFS_LOCAL_URL（或 GRAPH_NODE_URL、IPFS_URL）。也可用命令行覆盖：
 *   --graph-node-url=URL  --ipfs-url=URL
 */

import path from 'node:path'
import fs from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { getDeployUrls } from '../../scripts/load-deploy-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_DIR = path.resolve(__dirname)
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..')

const { graphNodeUrl, ipfsUrl, adminUrl } = getDeployUrls(REPO_ROOT, process.argv.slice(2))
const isWin = process.platform === 'win32'
const graphBin = isWin
  ? path.join(REPO_ROOT, 'node_modules', '.bin', 'graph.cmd')
  : path.join(REPO_ROOT, 'node_modules', '.bin', 'graph')
const graphExe = fs.existsSync(graphBin) ? graphBin : 'graph'

function run(cmd, cwd = PACKAGE_DIR, allowFail = false) {
  try {
    execSync(cmd, { cwd, stdio: 'inherit', shell: true })
  } catch (e) {
    if (!allowFail) throw e
  }
}

console.log('Uniswap V4 subgraph (base) → local Graph Node')
console.log('  Graph Node:', graphNodeUrl, '| Admin:', adminUrl, '| IPFS:', ipfsUrl)
console.log('')

run('yarn codegen')
run(`${graphExe} build`)
run(`${graphExe} create uniswap/uniswap-v4 --node ${adminUrl}`, PACKAGE_DIR, true)
run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 uniswap/uniswap-v4 subgraph.yaml`)

console.log('')
console.log('Deployed: ' + graphNodeUrl + '/subgraphs/name/uniswap/uniswap-v4')
console.log('')
