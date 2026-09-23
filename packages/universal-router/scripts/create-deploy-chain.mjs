/**
 * Scaffold a new production deploy chain (official Universal Router pattern).
 *
 * 1. Reads script/deployParameters/chains/<chainKey>.chain.json
 * 2. Writes script/deployParameters/Deploy<Pascal>.s.sol
 * 3. Updates scripts/deploy-addresses-networks.cjs chainId map
 * 4. Patches foundry.toml [rpc_endpoints] when rpcUrl is set
 * 5. Creates deploy-addresses/<chainKey>.json placeholder (post-broadcast fill-in)
 * 6. Runs sync-deploy-scripts.mjs (package.json deploy:* + turbo.json)
 *
 * Usage:
 *   node scripts/create-deploy-chain.mjs --config script/deployParameters/chains/my.chain.json
 *   node scripts/create-deploy-chain.mjs --config script/deployParameters/chains/_template.chain.json --force
 *   yarn create:deploy-chain -- --config script/deployParameters/chains/linea.chain.json
 *
 * Copy _template.chain.json → chains/<name>.chain.json, fill addresses from Uniswap deployments, then run this script.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { pascalSuffixToChainKey } = require('./deploy-chains-shared.cjs')

const ROOT = path.resolve(__dirname, '..')
const DEPLOY_PARAMS = path.join(ROOT, 'script', 'deployParameters')
const TEMPLATE_SOL = path.join(DEPLOY_PARAMS, 'deploy-chain.template.sol.txt')
const NETWORKS_CJS = path.join(ROOT, 'scripts', 'deploy-addresses-networks.cjs')
const FOUNDRY_TOML = path.join(ROOT, 'foundry.toml')
const DEPLOY_ADDRESSES_DIR = path.join(ROOT, 'deploy-addresses')
const SYNC_SCRIPT = path.join(ROOT, 'scripts', 'sync-deploy-scripts.mjs')

const STANDARD_PAIR_INIT =
  '0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f'
const STANDARD_POOL_INIT =
  '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54'

function parseArgs(argv) {
  const out = { config: null, force: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config' && argv[i + 1]) {
      out.config = path.resolve(ROOT, argv[++i])
    } else if (argv[i] === '--force') {
      out.force = true
    }
  }
  return out
}

function loadConfig(configPath) {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'))
  if (!raw.chainKey || !raw.pascalName || raw.chainId == null) {
    throw new Error('chain.json requires chainKey, pascalName, chainId')
  }
  if (!raw.params?.permit2) {
    throw new Error('chain.json requires params.permit2 (use canonical Permit2 address)')
  }
  if (!raw.unsupported) {
    throw new Error('chain.json requires unsupported (UnsupportedProtocol deploy address on chain)')
  }
  return raw
}

function solLiteral(value, fieldName) {
  if (value == null || value === '') {
    throw new Error(`Missing params.${fieldName}`)
  }
  const v = String(value).trim()
  if (v === '0x0' || v === '0x0000000000000000000000000000000000000000') {
    return 'address(0)'
  }
  if (v === 'UNSUPPORTED_PROTOCOL' || v === 'unsupported') {
    return 'UNSUPPORTED_PROTOCOL'
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(v) && !/^0x[0-9a-fA-F]{64}$/.test(v)) {
    throw new Error(`Invalid hex for ${fieldName}: ${v}`)
  }
  return v
}

function renderDeploySol(config) {
  let tpl = fs.readFileSync(TEMPLATE_SOL, 'utf8')
  const p = config.params
  const replacements = {
    '{{CHAIN_KEY}}': config.chainKey,
    '{{PASCAL_NAME}}': config.pascalName,
    '{{PERMIT2}}': solLiteral(p.permit2, 'permit2'),
    '{{WETH9}}': solLiteral(p.weth9, 'weth9'),
    '{{V2_FACTORY}}': solLiteral(p.v2Factory, 'v2Factory'),
    '{{V3_FACTORY}}': solLiteral(p.v3Factory, 'v3Factory'),
    '{{PAIR_INIT_CODE_HASH}}': solLiteral(
      p.pairInitCodeHash ?? STANDARD_PAIR_INIT,
      'pairInitCodeHash',
    ),
    '{{POOL_INIT_CODE_HASH}}': solLiteral(
      p.poolInitCodeHash ?? STANDARD_POOL_INIT,
      'poolInitCodeHash',
    ),
    '{{V4_POOL_MANAGER}}': solLiteral(p.v4PoolManager, 'v4PoolManager'),
    '{{PERMISSIONS_ADAPTER_FACTORY}}': solLiteral(
      p.permissionsAdapterFactory ?? '0x0000000000000000000000000000000000000000',
      'permissionsAdapterFactory',
    ),
    '{{V3_NFT_POSITION_MANAGER}}': solLiteral(p.v3NFTPositionManager, 'v3NFTPositionManager'),
    '{{V4_POSITION_MANAGER}}': solLiteral(p.v4PositionManager, 'v4PositionManager'),
    '{{SPOKE_POOL}}': solLiteral(p.spokePool ?? 'UNSUPPORTED_PROTOCOL', 'spokePool'),
    '{{UNSUPPORTED}}': solLiteral(config.unsupported, 'unsupported'),
  }
  for (const [key, val] of Object.entries(replacements)) {
    tpl = tpl.replaceAll(key, val)
  }
  return tpl
}

function updateNetworksCjs(chainKey, chainId) {
  let src = fs.readFileSync(NETWORKS_CJS, 'utf8')
  const keyLiteral = chainKey.includes('-') ? `'${chainKey}'` : chainKey
  const line = `  ${keyLiteral}: ${chainId},`
  if (new RegExp(`['"]?${chainKey.replace(/-/g, '\\-')}['"]?\\s*:`).test(src)) {
    src = src.replace(
      new RegExp(`['"]?${chainKey.replace(/-/g, '\\-')}['"]?\\s*:\\s*\\d+,?`),
      line.trimEnd(),
    )
  } else {
    src = src.replace(
      /module\.exports\.DEPLOY_NETWORK_TO_CHAIN_ID = \{\n/,
      `module.exports.DEPLOY_NETWORK_TO_CHAIN_ID = {\n${line}\n`,
    )
  }
  fs.writeFileSync(NETWORKS_CJS, src)
}

function updateFoundryRpc(chainKey, rpcUrl) {
  if (!rpcUrl) return
  let toml = fs.readFileSync(FOUNDRY_TOML, 'utf8')
  const rpcKey = chainKey.replace(/-/g, '_')
  const entry = `${rpcKey} = "${rpcUrl}"`
  if (toml.includes(`${rpcKey} =`)) {
    toml = toml.replace(new RegExp(`${rpcKey} = .*`), entry)
  } else if (toml.includes('[rpc_endpoints]')) {
    toml = toml.replace(/\[rpc_endpoints\]\n/, `[rpc_endpoints]\n${entry}\n`)
  } else {
    toml += `\n[rpc_endpoints]\n${entry}\n`
  }
  fs.writeFileSync(FOUNDRY_TOML, toml)
}

function writeDeployAddressesPlaceholder(chainKey) {
  const out = path.join(DEPLOY_ADDRESSES_DIR, `${chainKey}.json`)
  if (fs.existsSync(out)) return
  const placeholder = {
    _comment:
      'Fill after forge broadcast: UniversalRouterV2 / UniversalRouterV1_2_* / UnsupportedProtocol',
  }
  fs.writeFileSync(out, `${JSON.stringify(placeholder, null, 2)}\n`)
}

function runSyncDeployScripts() {
  const r = spawnSync(process.execPath, [SYNC_SCRIPT], { cwd: ROOT, stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function main() {
  const { config: configPath, force } = parseArgs(process.argv.slice(2))
  if (!configPath) {
    console.error(
      'Usage: node scripts/create-deploy-chain.mjs --config script/deployParameters/chains/<chain>.chain.json [--force]',
    )
    process.exit(1)
  }

  const config = loadConfig(configPath)
  const expectedKey = pascalSuffixToChainKey(config.pascalName)
  if (expectedKey !== config.chainKey && config.chainKey !== '_template') {
    console.warn(
      `[create-deploy-chain] chainKey "${config.chainKey}" != derived "${expectedKey}" from pascalName`,
    )
  }

  const outSol = path.join(DEPLOY_PARAMS, `Deploy${config.pascalName}.s.sol`)
  if (fs.existsSync(outSol) && !force) {
    console.error(`[create-deploy-chain] exists: ${outSol} (use --force to overwrite)`)
    process.exit(1)
  }

  fs.writeFileSync(outSol, renderDeploySol(config))
  console.log(`[create-deploy-chain] wrote ${path.relative(ROOT, outSol)}`)

  updateNetworksCjs(config.chainKey, config.chainId)
  console.log(`[create-deploy-chain] updated deploy-addresses-networks.cjs`)

  updateFoundryRpc(config.chainKey, config.rpcUrl)
  if (config.rpcUrl) console.log(`[create-deploy-chain] updated foundry.toml rpc_endpoints`)

  writeDeployAddressesPlaceholder(config.chainKey)
  runSyncDeployScripts()

  console.log(`\nNext steps:`)
  console.log(`  1. yarn workspace @laotl5342/universal-router deploy:${config.chainKey}`)
  console.log(`  2. After --broadcast, update deploy-addresses/${config.chainKey}.json`)
  console.log(`  3. yarn workspace @laotl5342/universal-router sync-deploy-addresses`)
}

main()
