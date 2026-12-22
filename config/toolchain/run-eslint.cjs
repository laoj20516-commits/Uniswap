/* eslint-env node */
/**
 * Run ESLint over the whole `config/` tree using `config/.eslintrc.cjs`.
 *
 * Usage (from this package):
 *   yarn lint
 *   yarn lint:fix
 *   node ./run-eslint.cjs --fix path/to/file.cjs
 */
'use strict'

const path = require('path')
const { spawnSync } = require('child_process')

const configRoot = path.resolve(__dirname, '..')
const eslintConfig = path.join(configRoot, '.eslintrc.cjs')

const userArgs = process.argv.slice(2)
const hasPositionalGlob = userArgs.some((a) => !a.startsWith('-'))

const args = [
  path.join(require.resolve('eslint/package.json'), '..', 'bin', 'eslint.js'),
  '--config',
  eslintConfig,
  '--max-warnings=0',
  ...userArgs,
]

if (!hasPositionalGlob) {
  // Default surface: all first-party JS under config/ (ignorePatterns in toolchain preset)
  args.push('.', '--ext', '.cjs,.js,.mjs')
}

const result = spawnSync(process.execPath, args, {
  cwd: configRoot,
  stdio: 'inherit',
  env: process.env,
  shell: false,
})

process.exit(result.status === null ? 1 : result.status)
