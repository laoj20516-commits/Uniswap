#!/usr/bin/env node
/**
 * Deploy Volume + crvUSD subgraphs to local Graph Node.
 * Run from repo root: node packages/volume-subgraphs/deploy-local.mjs
 * Or from this package: node deploy-local.mjs
 *
 * 1) volume/volume-mainnet: mustache mainnet config → codegen → build → deploy
 * 2) volume/crvusd-mainnet: codegen → build → deploy (no mustache)
 *
 * Graph Node / IPFS：从仓库根 .env.defaults / .env 读取 GRAPH_NODE_LOCAL_URL、IPFS_LOCAL_URL，
 * 或命令行 --graph-node-url=URL --ipfs-url=URL
 */

import path from 'node:path'
import fs from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { getDeployUrls } from '../../scripts/load-deploy-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_DIR = path.resolve(__dirname)
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..')
const ENV_ROOT = path.resolve(PACKAGE_DIR, '..', '..')
const VOLUME_SUBGRAPH_DIR = path.join(PACKAGE_DIR, 'subgraphs', 'volume')
const CRVUSD_SUBGRAPH_DIR = path.join(PACKAGE_DIR, 'subgraphs', 'crvusd')

const { graphNodeUrl, ipfsUrl, adminUrl } = getDeployUrls(ENV_ROOT, process.argv.slice(2))
const isWin = process.platform === 'win32'
function findGraph() {
  const candidates = [
    path.join(PACKAGE_DIR, 'node_modules', '.bin', isWin ? 'graph.cmd' : 'graph'),
    path.join(REPO_ROOT, 'node_modules', '.bin', isWin ? 'graph.cmd' : 'graph'),
    path.join(ENV_ROOT, 'node_modules', '.bin', isWin ? 'graph.cmd' : 'graph'),
  ]
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return 'graph'
}
const graphExe = findGraph()

function run(cmd, cwd = PACKAGE_DIR, allowFail = false) {
  try {
    execSync(cmd, { cwd, stdio: 'inherit', shell: true })
  } catch (e) {
    if (!allowFail) throw e
  }
}

console.log('Volume subgraphs → local Graph Node')
console.log('  Graph Node:', graphNodeUrl, '| Admin:', adminUrl, '| IPFS:', ipfsUrl)
console.log('')

// -------- volume (volume/volume-mainnet) --------
console.log('--- 1/2 volume/volume-mainnet ---')
console.log('Preparing mainnet config (mustache)...')
run('yarn exec mustache config/mainnet.json subgraphs/volume/subgraph.template.yaml > subgraphs/volume/subgraph.yaml', PACKAGE_DIR)
run('yarn exec mustache config/mainnet.json subgraphs/volume/src/mapping.template.ts > subgraphs/volume/src/mapping.ts', PACKAGE_DIR)
run('yarn exec mustache config/mainnet.json subgraphs/volume/src/services/rebase/rebase.template.ts > subgraphs/volume/src/services/rebase/rebase.ts', PACKAGE_DIR)
console.log('Codegen + build + deploy...')
run(`${graphExe} codegen`, VOLUME_SUBGRAPH_DIR)
run(`${graphExe} build`, VOLUME_SUBGRAPH_DIR)
run(`${graphExe} create volume/volume-mainnet --node ${adminUrl}`, VOLUME_SUBGRAPH_DIR, true)
run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 volume/volume-mainnet subgraph.yaml`, VOLUME_SUBGRAPH_DIR)
console.log('Deployed: ' + graphNodeUrl + '/subgraphs/name/volume/volume-mainnet')
console.log('')

// -------- crvusd (volume/crvusd-mainnet) --------
console.log('--- 2/2 volume/crvusd-mainnet ---')
console.log('Codegen + build + deploy...')
run(`${graphExe} codegen`, CRVUSD_SUBGRAPH_DIR)
run(`${graphExe} build`, CRVUSD_SUBGRAPH_DIR)
run(`${graphExe} create volume/crvusd-mainnet --node ${adminUrl}`, CRVUSD_SUBGRAPH_DIR, true)
run(`${graphExe} deploy --node ${adminUrl} --ipfs ${ipfsUrl} --version-label v0.0.1 volume/crvusd-mainnet subgraph.yaml`, CRVUSD_SUBGRAPH_DIR)
console.log('Deployed: ' + graphNodeUrl + '/subgraphs/name/volume/crvusd-mainnet')
console.log('')

console.log('Done. Set in .env.defaults:')
console.log('  VOLUME_MAINNET_SUBGRAPH_URL=' + graphNodeUrl + '/subgraphs/name/volume/volume-mainnet')
console.log('  CRVUSD_MAINNET_SUBGRAPH_URL=' + graphNodeUrl + '/subgraphs/name/volume/crvusd-mainnet')
