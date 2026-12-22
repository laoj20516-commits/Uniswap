/**
 * CLI: print local pool/token coverage and optional pair check.
 *
 * Usage:
 *   yarn report:local-data-coverage
 *   yarn report:local-data-coverage --chain 1 --token0 0x... --token1 0x... --quote-graph
 *   yarn report:local-data-coverage --refresh-pools   # runs yarn generate:local-pools-data
 *
 * One-shot CLI: disable GraphQL cache cleanup timers before loading backend modules.
 */
process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD ??= '1'
process.env.BACKEND_CLI_QUIET_STARTUP ??= '1'

function parseArgs(argv: string[]): {
  chainId?: number
  token0?: string
  token1?: string
  refreshPools: boolean
  quoteGraph: boolean
} {
  let chainId: number | undefined
  let token0: string | undefined
  let token1: string | undefined
  let refreshPools = false
  let quoteGraph = false
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--refresh-pools') {
      refreshPools = true
      continue
    }
    if (a === '--quote-graph') {
      quoteGraph = true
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
  return { chainId, token0, token1, refreshPools, quoteGraph }
}

async function main(): Promise<void> {
  const {
    explainCommonLocalOnlyLogs,
    getLocalDataCoverageSummary,
    getPairCoverage,
    getQuoteGraphPairCoverageReport,
    LOCAL_DATA_REFRESH_COMMANDS,
    runGenerateLocalPoolsData,
  } = await import('../services/localDataCoverageService.js')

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
    if (args.quoteGraph) {
      const graph = getQuoteGraphPairCoverageReport(args.chainId, args.token0, args.token1)
      console.log('Quote graph coverage:', JSON.stringify(graph, null, 2))
      if (!graph.pairEligibleForProvider) {
        console.log(
          '\nQuote provider will fast-fail (token_not_in_local_graph) until pools linking these tokens exist in localPools/unified.'
        )
        console.log('Refresh:', LOCAL_DATA_REFRESH_COMMANDS.poolsFromSubgraph)
      } else if (graph.directPoolCount === 0) {
        console.log(
          '\nBoth tokens are in the multihop graph but have no direct pool; routing depends on LocalGraphRouteProvider connectivity within maxHops.'
        )
      }
    }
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

main()
  .then(() => {
    process.exit(0)
  })
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
