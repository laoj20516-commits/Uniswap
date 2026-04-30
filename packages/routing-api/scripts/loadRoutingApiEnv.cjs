'use strict'

/**
 * routing-api 环境加载顺序：
 * 1) monorepo 根目录 `.env.defaults`（override: false，不覆盖已存在的环境变量）
 * 2) `packages/routing-api/.env`（override: true，本地覆盖，含 UNISWAP_ROUTING_API / ARCHIVE_NODE_RPC / UNICORN_SECRET）
 *
 * E2E、get_quote、Hardhat fork、Mocha integ 等应通过本模块或 `test/mocha/loadTestEnv.cjs` 统一入口加载。
 */
const path = require('path')
const fs = require('fs')
const dotenv = require('dotenv')
const { envDefaultsPathFrom } = require('./resolve-repo-env-defaults.cjs')

const packageRoot = path.join(__dirname, '..')
const packageEnvPath = path.join(packageRoot, '.env')

function loadRoutingApiEnv() {
  try {
    const defaultsPath = envDefaultsPathFrom(packageRoot)
    dotenv.config({ path: defaultsPath, override: false })
  } catch (e) {
    console.warn('[loadRoutingApiEnv] skipped monorepo .env.defaults:', e.message || e)
  }

  if (fs.existsSync(packageEnvPath)) {
    dotenv.config({ path: packageEnvPath, override: true })
  }
}

loadRoutingApiEnv()

module.exports = { loadRoutingApiEnv, packageRoot, packageEnvPath }
