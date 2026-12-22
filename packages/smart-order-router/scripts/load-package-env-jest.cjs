/**
 * Jest setupFiles entry: load package `.env` / `.env.local` before any test module.
 */
const path = require('path')
const loadPackageEnv = require('./load-package-env.cjs')
loadPackageEnv(path.join(__dirname, '..'))
