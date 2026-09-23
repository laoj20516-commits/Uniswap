/**
 * Sync deploy:* yarn scripts (package.json) and turbo tasks (repo root turbo.json)
 * from script/deployParameters/Deploy*.s.sol.
 *
 * Run: node scripts/sync-deploy-scripts.mjs
 *   yarn workspace @laotl5342/universal-router sync:deploy-scripts
 *   yarn sync:universal-router-deploy   (from repo root)
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { discoverDeployChains, chainKeyToRpcEnvVar } = require('./deploy-chains-shared.cjs')

const PACKAGE_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..')
const PACKAGE_JSON = path.join(PACKAGE_ROOT, 'package.json')
const TURBO_JSON = path.join(REPO_ROOT, 'turbo.json')

const PACKAGE_NAME = '@laotl5342/universal-router'
const TURBO_DEPLOY_PREFIX = `${PACKAGE_NAME}#deploy:`

const RESERVED_DEPLOY_SCRIPTS = new Set(['deploy', 'deploy:list', 'deploy:all', 'sync:deploy-scripts'])

const DEPLOY_TURBO_TASK_TEMPLATE = {
  inputs: [
    'script/**',
    'contracts/**',
    'lib/**',
    'foundry.toml',
    'remappings.txt',
    'scripts/forge-deploy-chain.cjs',
    'scripts/deploy-chains-shared.cjs',
  ],
  outputs: ['broadcast/**', 'deploy-addresses/**'],
  dependsOn: [`${PACKAGE_NAME}#forge:build`],
  cache: false,
  env: [
    'PRIVATE_KEY',
    'DEPLOYER_PRIVATE_KEY',
    'INFURA_API_KEY',
    'INFURA_KEY',
    'REACT_APP_INFURA_KEY',
    'ETHERSCAN_API_KEY',
  ],
}

function buildTurboDeployTask(chainKey) {
  const rpcEnv = chainKeyToRpcEnvVar(chainKey)
  return {
    ...DEPLOY_TURBO_TASK_TEMPLATE,
    env: [...DEPLOY_TURBO_TASK_TEMPLATE.env, rpcEnv],
  }
}

function syncPackageJson(chains) {
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8'))
  const scripts = { ...pkg.scripts }

  for (const key of Object.keys(scripts)) {
    if (key.startsWith('deploy:') && !RESERVED_DEPLOY_SCRIPTS.has(key)) {
      delete scripts[key]
    }
  }

  scripts['sync:deploy-scripts'] = 'node scripts/sync-deploy-scripts.mjs'
  scripts.deploy = scripts.deploy ?? 'node scripts/forge-deploy-chain.cjs'
  scripts['deploy:list'] = scripts['deploy:list'] ?? 'node scripts/list-forge-deploy-chains.cjs'
  scripts['deploy:all'] = 'node scripts/forge-deploy-all-chains.cjs'

  for (const { chainKey } of chains) {
    scripts[`deploy:${chainKey}`] = `node scripts/forge-deploy-chain.cjs ${chainKey}`
  }

  pkg.scripts = scripts
  fs.writeFileSync(PACKAGE_JSON, `${JSON.stringify(pkg, null, 2)}\n`)
  console.log(`[sync-deploy-scripts] package.json: ${chains.length} deploy:<chain> scripts`)
}

function buildDeployTurboTasks(chains) {
  const deployTasks = {}
  for (const { chainKey } of chains) {
    deployTasks[`${TURBO_DEPLOY_PREFIX}${chainKey}`] = buildTurboDeployTask(chainKey)
  }
  deployTasks[`${TURBO_DEPLOY_PREFIX}all`] = {
    dependsOn: chains.map(({ chainKey }) => `${TURBO_DEPLOY_PREFIX}${chainKey}`),
    cache: false,
    env: DEPLOY_TURBO_TASK_TEMPLATE.env,
  }
  return deployTasks
}

const INSERT_DEPLOY_TASKS_AFTER = `${PACKAGE_NAME}#test:all`

function syncTurboJson(chains) {
  const turbo = JSON.parse(fs.readFileSync(TURBO_JSON, 'utf8'))
  const deployTasks = buildDeployTurboTasks(chains)
  const tasks = {}

  for (const [key, value] of Object.entries(turbo.tasks)) {
    if (key.startsWith(TURBO_DEPLOY_PREFIX)) continue
    tasks[key] = value
    if (key === INSERT_DEPLOY_TASKS_AFTER) {
      Object.assign(tasks, deployTasks)
    }
  }

  if (!tasks[`${TURBO_DEPLOY_PREFIX}all`]) {
    Object.assign(tasks, deployTasks)
  }

  tasks[`${PACKAGE_NAME}#sync:deploy-scripts`] = {
    inputs: [
      'script/deployParameters/**',
      'scripts/sync-deploy-scripts.mjs',
      'scripts/deploy-chains-shared.cjs',
      'scripts/forge-deploy-chain.cjs',
      'scripts/forge-deploy-all-chains.cjs',
      'package.json',
    ],
    outputs: [],
    cache: false,
  }

  turbo.tasks = tasks
  fs.writeFileSync(TURBO_JSON, `${JSON.stringify(turbo, null, 2)}\n`)
  console.log(`[sync-deploy-scripts] turbo.json: ${chains.length} deploy:* tasks + deploy:all`)
}

function main() {
  const chains = discoverDeployChains()
  if (chains.length === 0) {
    console.error('[sync-deploy-scripts] no Deploy*.s.sol files found')
    process.exit(1)
  }
  syncPackageJson(chains)
  syncTurboJson(chains)
  console.log('[sync-deploy-scripts] done. Chains:', chains.map((c) => c.chainKey).join(', '))
}

main()
