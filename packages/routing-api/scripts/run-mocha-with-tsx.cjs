'use strict'

/**
 * Run Mocha against TypeScript specs on Node 18–22+.
 *
 * Production note: `ts-mocha` / `ts-node/register` break on Node 22 when Mocha falls back
 * to ESM `import()` for `.ts` (`ERR_UNKNOWN_FILE_EXTENSION` / extensionless CJS resolve).
 * `tsx` is the monorepo-standard TS runtime for this case (same approach as backend scripts).
 *
 * Usage (from packages/routing-api):
 *   node scripts/run-mocha-with-tsx.cjs [mocha args...]
 */
const { spawnSync } = require('child_process')
const path = require('path')

const pkgRoot = path.join(__dirname, '..')

function resolveMochaBin() {
  try {
    return require.resolve('mocha/bin/mocha', { paths: [pkgRoot] })
  } catch {
    return require.resolve('mocha/bin/mocha')
  }
}

const mochaBin = resolveMochaBin()
const remapDts = path.join(pkgRoot, 'test', 'mocha', 'remapDtsToJs.cjs')
const result = spawnSync(
  process.execPath,
  ['--import', 'tsx', '-r', remapDts, mochaBin, ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    cwd: pkgRoot,
    env: {
      ...process.env,
      // Prefer test tsconfig (no runtime paths to *.d.ts)
      TSX_TSCONFIG_PATH: process.env.TSX_TSCONFIG_PATH || path.join(pkgRoot, 'tsconfig.test.json'),
    },
  },
)

if (result.error) {
  process.stderr.write(`${result.error.message}\n`)
  process.exit(1)
}
process.exit(result.status === null ? 1 : result.status)
