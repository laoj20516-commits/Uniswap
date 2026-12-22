/**
 * Hardhat 等入口：与 `loadRoutingApiEnv.cjs` 一致（根 .env.defaults + packages/routing-api/.env）。
 */
module.exports = function loadMonorepoEnvForRoutingApi() {
  require('./loadRoutingApiEnv.cjs')
}
