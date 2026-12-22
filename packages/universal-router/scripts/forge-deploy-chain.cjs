/**
 * Run a Foundry deploy script from script/deployParameters/.
 *
 * Usage:
 *   node scripts/forge-deploy-chain.cjs <chain> [--broadcast] [--verify]
 *
 * Examples:
 *   node scripts/forge-deploy-chain.cjs mainnet
 *   node scripts/forge-deploy-chain.cjs base --broadcast
 *
 * Chains are discovered from Deploy*.s.sol (see deploy-chains-shared.cjs).
 */

const { spawnSync } = require('child_process')
const { resolveForgeExecutable } = require('./resolve-forge.cjs')
const {
  PACKAGE_ROOT,
  buildChainsMap,
  resolveInfuraKey,
  resolveRpcUrl,
} = require('./deploy-chains-shared.cjs')

const CHAINS = buildChainsMap()

function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const chain = args.find((a) => !a.startsWith('-'))
  if (!chain || !CHAINS[chain]) {
    console.error(`Usage: node scripts/forge-deploy-chain.cjs <chain> [--broadcast] [--verify]`)
    console.error(`Chains: ${Object.keys(CHAINS).join(', ')}`)
    process.exit(1)
  }

  const contract = CHAINS[chain]
  const scriptPath = `script/deployParameters/${contract}.s.sol:${contract}`
  const broadcast = args.includes('--broadcast')
  const verify = args.includes('--verify')

  const rpcUrl = resolveRpcUrl(chain)
  const forgeArgs = ['script', scriptPath, '-vvv']
  if (rpcUrl) {
    forgeArgs.push('--rpc-url', rpcUrl)
  }
  if (broadcast) forgeArgs.push('--broadcast')
  if (verify) forgeArgs.push('--verify')

  const privateKey = process.env.PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY
  if (privateKey) forgeArgs.push('--private-key', privateKey)

  const forge = resolveForgeExecutable()
  const result = spawnSync(forge, forgeArgs, {
    cwd: PACKAGE_ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32' && forge === 'forge',
    env: {
      ...process.env,
      INFURA_API_KEY: resolveInfuraKey(),
    },
  })
  process.exit(result.status ?? 1)
}

main()
