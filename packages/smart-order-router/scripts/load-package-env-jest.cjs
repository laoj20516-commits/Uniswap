/**
 * Jest setupFiles entry: load monorepo defaults then package `.env` / `.env.local`
 * before any test module (replaces per-file `require('./load-monorepo-env.cjs')`).
 */
const path = require('path')

require('./load-monorepo-env.cjs')()
const loadPackageEnv = require('./load-package-env.cjs')
loadPackageEnv(path.join(__dirname, '..'))
