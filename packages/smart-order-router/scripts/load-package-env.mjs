/**
 * Load `packages/smart-order-router/.env` then `.env.local` into `process.env`.
 * Shell-provided variables win over `.env`; `.env.local` overrides `.env` for keys it sets.
 *
 * Implementation: scripts/load-package-env.cjs (shared with CLI, Jest, Hardhat).
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const loadPackageEnvCjs = require('./load-package-env.cjs')

/**
 * @param {string} rootDir - package root (parent of `scripts/`)
 */
export function loadPackageEnv(rootDir) {
  loadPackageEnvCjs(rootDir)
}
