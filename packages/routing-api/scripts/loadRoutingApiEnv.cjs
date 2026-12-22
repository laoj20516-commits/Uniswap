'use strict'

/**
 * routing-api 环境加载顺序：
 * 1) monorepo 根目录 `.env.defaults`（override: false，不覆盖已存在的环境变量）
 * 2) `packages/routing-api/.env`（override: true，本地覆盖，含 UNISWAP_ROUTING_API / ARCHIVE_NODE_RPC / UNICORN_SECRET）
 *
 * When integ/e2e auto-started the monorepo backend on a resolved port, preserve those
 * bindings so a later require of this module cannot reset them from `.env` (fixed :4000).
 *
 * E2E、get_quote、Hardhat fork、Mocha integ 等应通过本模块或 `test/mocha/loadTestEnv.cjs` 统一入口加载。
 */
const path = require('path')
const fs = require('fs')
const dotenv = require('dotenv')
const { envDefaultsPathFrom } = require('./resolve-repo-env-defaults.cjs')

const packageRoot = path.join(__dirname, '..')
const packageEnvPath = path.join(packageRoot, '.env')

const AUTO_STARTED_PRESERVE_KEYS = [
  'UNISWAP_ROUTING_API',
  'ROUTING_API_BASE_URL',
  'GQL_URL',
  'GQL_H_ORGN',
  'BACKEND_PORT',
]

function isBackendAutoStarted(env = process.env) {
  return (
    env.E2E_BACKEND_AUTO_STARTED === '1' ||
    env.E2E_BACKEND_AUTO_STARTED === 'true' ||
    env.INTEG_BACKEND_AUTO_STARTED === '1' ||
    env.INTEG_BACKEND_AUTO_STARTED === 'true'
  )
}

function loadRoutingApiEnv() {
  try {
    const defaultsPath = envDefaultsPathFrom(packageRoot)
    dotenv.config({ path: defaultsPath, override: false })
  } catch (e) {
    console.warn('[loadRoutingApiEnv] skipped monorepo .env.defaults:', e.message || e)
  }

  if (fs.existsSync(packageEnvPath)) {
    const preserve = isBackendAutoStarted()
    const saved = {}
    if (preserve) {
      for (const key of AUTO_STARTED_PRESERVE_KEYS) {
        if (process.env[key] != null && String(process.env[key]).trim() !== '') {
          saved[key] = process.env[key]
        }
      }
    }
    dotenv.config({ path: packageEnvPath, override: true })
    if (preserve) {
      Object.assign(process.env, saved)
    }
  }
}

loadRoutingApiEnv()

module.exports = { loadRoutingApiEnv, packageRoot, packageEnvPath, isBackendAutoStarted }
