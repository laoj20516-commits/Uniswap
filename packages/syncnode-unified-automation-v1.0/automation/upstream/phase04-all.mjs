import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const steps = [
  'phase04-preflight.mjs',
  'phase04-integrity.mjs',
  'dependencies.mjs',
  'supply-chain.mjs',
  'build.mjs',
  'native-test.mjs',
  'phase04-verify.mjs',
  'phase04-report.mjs',
]

let failed = false
for (const step of steps) {
  console.log(`\n=== ${step} ===`)
  const r = spawnSync(process.execPath, [join(here, step)], {
    stdio: 'inherit',
    env: process.env,
  })
  if (r.status !== 0) {
    console.error(`Step failed: ${step} (exit ${r.status})`)
    failed = true
    // continue to gather as much evidence as possible
  }
}
process.exitCode = failed ? 1 : 0
