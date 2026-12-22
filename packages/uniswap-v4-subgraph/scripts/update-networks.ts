/**
 * Update networks.json with a new PositionManager address after deployment.
 *
 * Usage:
 *   yarn update-networks <network> <positionManagerAddress> [startBlock]
 *   yarn update-networks base 0x1234...abcd 25350993
 *
 * Optionally regenerate subgraph:
 *   yarn update-networks base 0x1234...abcd 25350993 --regenerate
 *
 * Networks: sepolia, base-sepolia, arbitrum-sepolia, base, arbitrum-one,
 *   mainnet, optimism, matic, bsc, avalanche, etc.
 */

import * as fs from 'fs'
import * as path from 'path'
import { execSync } from 'child_process'

const networksPath = path.join(__dirname, '..', 'networks.json')

function main() {
  const args = process.argv.slice(2)
  const regenerateIndex = args.indexOf('--regenerate')
  const regenerate = regenerateIndex !== -1
  if (regenerate) {args.splice(regenerateIndex, 1)}

  const network = args[0]
  const positionManagerAddress = args[1]
  const startBlock = args[2] ? parseInt(args[2], 10) : undefined

  if (!network || !positionManagerAddress) {
    console.error('Usage: yarn update-networks <network> <positionManagerAddress> [startBlock] [--regenerate]')
    console.error('Example: yarn update-networks base 0x7C5f5A4bBd8fD63184577525326123B519429bDc 25350993 --regenerate')
    process.exit(1)
  }

  const addr = positionManagerAddress.toLowerCase()
  if (!/^0x[a-fA-F0-9]{40}$/.test(addr)) {
    console.error('Invalid address:', positionManagerAddress)
    process.exit(1)
  }

  const networks: Record<string, Record<string, { address: string; startBlock: number }>> = JSON.parse(
    fs.readFileSync(networksPath, 'utf8')
  )

  if (!networks[network]) {
    console.error(`Network "${network}" not found in networks.json`)
    console.error('Available:', Object.keys(networks).join(', '))
    process.exit(1)
  }

  const prev = networks[network].PositionManager
  const newStartBlock = startBlock ?? prev?.startBlock ?? 0

  networks[network].PositionManager = {
    address: addr,
    startBlock: newStartBlock,
  }

  fs.writeFileSync(networksPath, JSON.stringify(networks, null, 2), 'utf8')
  console.log(`Updated networks.json: ${network}.PositionManager`)
  console.log(`  address: ${addr}`)
  console.log(`  startBlock: ${newStartBlock}`)

  // Update chains.ts positionManagerAddress for same-tx correlation
  const poolManagerAddr = networks[network].PoolManager?.address
  if (poolManagerAddr) {
    const chainsPath = path.join(__dirname, '..', 'src', 'utils', 'chains.ts')
    const poolManagerLower = poolManagerAddr.toLowerCase()
    let chainsContent = fs.readFileSync(chainsPath, 'utf8')
    const replacePattern = new RegExp(
      `(poolManagerAddress: '${poolManagerLower}',\\s*positionManagerAddress: ')0x[a-fA-F0-9]{40}(')`,
      'g'
    )
    const prevChains = chainsContent
    chainsContent = chainsContent.replace(replacePattern, `$1${addr}$2`)
    if (chainsContent !== prevChains) {
      fs.writeFileSync(chainsPath, chainsContent, 'utf8')
      console.log(`Updated chains.ts: ${network}.positionManagerAddress -> ${addr}`)
    } else {
      console.warn(`Warning: Could not find matching block in chains.ts for network "${network}" (poolManager: ${poolManagerLower})`)
    }
  }

  if (regenerate) {
    console.log('\nRegenerating subgraph.yaml...')
    execSync(`yarn generate-subgraph ${network}`, {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
    })
  }
}

main()
