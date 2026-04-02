/**
 * CLI: print local pool/token coverage and optional pair check.
 *
 * Usage:
 *   tsx src/scripts/reportLocalDataCoverage.ts
 *   tsx src/scripts/reportLocalDataCoverage.ts --chain 1 --token0 0x... --token1 0x...
 *   tsx src/scripts/reportLocalDataCoverage.ts --refresh-pools   # runs yarn generate:local-pools-data
 */

import {
  explainCommonLocalOnlyLogs,
  getLocalDataCoverageSummary,
  getPairCoverage,
  LOCAL_DATA_REFRESH_COMMANDS,
  runGenerateLocalPoolsData,
} from '../services/localDataCoverageService.js'

function parseArgs(argv: string[]): {
  chainId?: number
  token0?: string
  token1?: string
  refreshPools: boolean
} {
  let chainId: number | undefined
  let token0: string | undefined
  let token1: string | undefined
  let refreshPools = false
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--refresh-pools') {
      refreshPools = true
      continue
    }
    if (a === '--chain' && argv[i + 1]) {
      chainId = Number.parseInt(argv[++i], 10)
      continue
    }
    if (a === '--token0' && argv[i + 1]) {
      token0 = argv[++i]
      continue
    }
    if (a === '--token1' && argv[i + 1]) {
      token1 = argv[++i]
      continue
    }
  }
  return { chainId, token0, token1, refreshPools }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv)

  if (args.refreshPools) {
    console.log('Running', LOCAL_DATA_REFRESH_COMMANDS.poolsFromSubgraph, '...\n')
    const code = await runGenerateLocalPoolsData({ stdio: 'inherit' })
    if (code !== 0) {
      process.exit(code)
    }
    console.log('\n--- Coverage after refresh ---\n')
  }

  const summary = getLocalDataCoverageSummary()
  console.log(JSON.stringify(summary, null, 2))
  console.log('')

  if (
    args.chainId != null &&
    !Number.isNaN(args.chainId) &&
    args.token0 &&
    args.token1
  ) {
    const pair = getPairCoverage(args.chainId, args.token0, args.token1)
    console.log('Pair coverage:', JSON.stringify(pair, null, 2))
    if (pair.directPoolCount === 0) {
      console.log(
        '\nNo direct pools in local JSON for this pair. Routing may still use multi-hop if intermediate pools exist.'
      )
      console.log('Refresh pools:', LOCAL_DATA_REFRESH_COMMANDS.poolsFromSubgraph)
    }
    console.log('')
  }

  console.log(explainCommonLocalOnlyLogs())
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
