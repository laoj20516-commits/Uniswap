/**
 * CLI: verify cloud-production Default → EXTRA ordering for all EXTRA chains.
 *
 * Usage: yarn workspace backend verify:rpc-cloud-default-extra
 */
import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import {
  listCloudDefaultExtraChains,
  verifyAllCloudProductionDefaultBeforeExtra,
} from '../src/utils/rpcCloudProductionOrder.js'

loadRepoEnvDefaultsOnce()

function main(): void {
  const specs = listCloudDefaultExtraChains()
  const results = verifyAllCloudProductionDefaultBeforeExtra()
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!
    const result = results[i]!
    process.stdout.write(
      `OK chainId=${spec.chainId} defaultIdx=${result.defaultIndex} firstExtraIdx=${result.firstExtraIndex}\n`,
    )
  }
  process.stdout.write(`cloud Default→EXTRA closed-loop: ${results.length} chain(s) passed\n`)
}

try {
  main()
} catch (err) {
  process.stderr.write(
    `FAIL cloud Default→EXTRA: ${err instanceof Error ? err.message : String(err)}\n`,
  )
  process.exit(1)
}
