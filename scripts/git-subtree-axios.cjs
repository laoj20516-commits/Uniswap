#!/usr/bin/env node
/**
 * Git subtree helpers for vendored axios under packages/axios/vendor/axios.
 * Requires a clean working tree (`git status`).
 *
 * First-time (no vendor yet): node scripts/git-subtree-axios.cjs add [ref=v1.10.0]
 * Update: node scripts/git-subtree-axios.cjs pull [ref=v1.10.0]
 *
 * After add/pull, re-apply ESM typings from the axios package workspace:
 *   yarn workspace @laotl5342/axios vendor:patch-esm-dts
 * (Also chained automatically when using package.json vendor:subtree-add / vendor:subtree-pull.)
 */
const { execSync } = require('child_process')
const path = require('path')

const prefix = 'packages/axios/vendor/axios'
const remote = 'https://github.com/axios/axios.git'
const ref = process.argv[3] || 'v1.10.0'
const cmd = process.argv[2]

function run(s) {
  console.log('>', s)
  execSync(s, { stdio: 'inherit', cwd: path.resolve(__dirname, '..') })
}

if (cmd === 'add') {
  run(`git subtree add --prefix=${prefix} ${remote} ${ref} --squash`)
} else if (cmd === 'pull') {
  run(`git subtree pull --prefix=${prefix} ${remote} ${ref} --squash`)
} else {
  console.error('Usage: node scripts/git-subtree-axios.cjs <add|pull> [ref]')
  process.exit(1)
}
