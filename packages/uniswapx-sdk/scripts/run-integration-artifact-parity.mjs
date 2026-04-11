/**
 * Run artifact parity at uniswapx-sdk root (ts-node + ESM). Does not run
 * `yarn install` under integration/: that directory is not a Yarn workspace member,
 * so Yarn 4 at monorepo root fails to resolve a locator for it.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const sdkRoot = path.join(__dirname, '..')

function run(label, command, args, cwd, extraEnv = {}) {
  const shell = process.platform === 'win32'
  const r = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell,
    env: { ...process.env, ...extraEnv },
  })
  if (r.error) {
    console.error(`[run-integration-artifact-parity] ${label} failed to spawn:`, r.error.message)
    process.exit(1)
  }
  if (r.status !== 0 && r.status !== null) {
    process.exit(r.status)
  }
}

const entry = path.join(__dirname, 'run-artifact-parity-entry.ts')

run(
  'artifact parity (ts-node)',
  process.execPath,
  // `--import ts-node/esm` can load the entry before TS hooks apply (ERR_UNKNOWN_FILE_EXTENSION on .ts).
  ['--loader', 'ts-node/esm', entry],
  sdkRoot,
  { TS_NODE_TRANSPILE_ONLY: '1' },
)
