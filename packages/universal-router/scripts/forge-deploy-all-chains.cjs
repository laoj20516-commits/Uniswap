/**
 * Run forge deploy for every chain under script/deployParameters/ (simulation by default).
 *
 * Usage:
 *   node scripts/forge-deploy-all-chains.cjs [--broadcast] [--verify]
 *   yarn deploy:all
 *   yarn deploy:all --broadcast
 */

const { spawnSync } = require('child_process')
const path = require('path')
const { discoverDeployChains } = require('./deploy-chains-shared.cjs')

const ROOT = path.resolve(__dirname, '..')

function main() {
  const extraArgs = process.argv.slice(2).filter((a) => a !== '--')
  const chains = discoverDeployChains()

  console.log(`[forge-deploy-all] ${chains.length} chains (${extraArgs.join(' ') || 'dry-run'})`)

  let failed = 0
  for (const { chainKey } of chains) {
    console.log(`\n[forge-deploy-all] === ${chainKey} ===`)
    const result = spawnSync(
      process.execPath,
      [path.join(__dirname, 'forge-deploy-chain.cjs'), chainKey, ...extraArgs],
      { cwd: ROOT, stdio: 'inherit' },
    )
    if (result.status !== 0) failed += 1
  }

  if (failed > 0) {
    console.error(`\n[forge-deploy-all] ${failed}/${chains.length} chain(s) failed`)
    process.exit(1)
  }
  console.log(`\n[forge-deploy-all] all ${chains.length} chains completed`)
}

main()
