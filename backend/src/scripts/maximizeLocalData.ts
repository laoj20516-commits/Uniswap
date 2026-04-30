/**
 * Run the default pipeline to maximize local JSON coverage (pools, unified, tokens, prices, …).
 *
 * Usage (from backend/):
 *   yarn maximize:local-data
 *   yarn maximize:local-data --quick          # skip slower optional steps
 *   yarn maximize:local-data --dry-run      # print steps only
 *   yarn maximize:local-data --continue-on-error   # keep going after a failing step (debug)
 */

import {
  MAX_LOCAL_DATA_PIPELINE,
  runYarnScript,
  type MaximizePipelineStep,
} from '../services/localDataMaximizePipeline.js'

function parseArgs(argv: string[]): { quick: boolean; dryRun: boolean; continueOnError: boolean } {
  return {
    quick: argv.includes('--quick'),
    dryRun: argv.includes('--dry-run'),
    continueOnError: argv.includes('--continue-on-error'),
  }
}

function filterSteps(quick: boolean): MaximizePipelineStep[] {
  if (!quick) {return [...MAX_LOCAL_DATA_PIPELINE]}
  return MAX_LOCAL_DATA_PIPELINE.filter((s) => !s.skipInQuick)
}

async function main(): Promise<void> {
  const { quick, dryRun, continueOnError } = parseArgs(process.argv)
  const steps = filterSteps(quick)

  console.log(
    quick
      ? '[maximize:local-data] Mode: --quick (skipping steps marked skipInQuick)\n'
      : '[maximize:local-data] Mode: full\n'
  )
  console.log('Prerequisites: subgraph URLs reachable (pools), RPC/API as required by each script.\n')

  if (dryRun) {
    for (const s of steps) {
      const tag = s.optional ? ' [optional]' : ''
      console.log(`  - ${s.id}: yarn ${s.yarnScript}${tag}`)
      console.log(`    ${s.description}`)
    }
    console.log(`\n${steps.length} step(s). Run without --dry-run to execute.`)
    return
  }

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    const label = `[${i + 1}/${steps.length}] ${s.id}`
    console.log(`\n>>> ${label}: yarn ${s.yarnScript}`)
    console.log(`    ${s.description}`)

    const code = await runYarnScript(s.yarnScript)
    if (code === 0) {continue}

    if (s.optional) {
      console.warn(`\n[WARN] ${label} exited ${code} (optional — continuing)`)
      continue
    }

    if (continueOnError) {
      console.warn(`\n[WARN] ${label} exited ${code} (--continue-on-error)`)
      continue
    }

    console.error(`\n[ERROR] ${label} failed with exit ${code}. Fix the issue or use --continue-on-error.`)
    process.exit(code)
  }

  console.log('\n[maximize:local-data] Done. Optional: yarn report:local-data-coverage')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
