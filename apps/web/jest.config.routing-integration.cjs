/* eslint-env node */
/**
 * 仅跑 `useRoutingAPITrade.integration.test.tsx`：需本机/CI 已起 backend（如 :4000），且 `RUN_ROUTING_INTEGRATION=1`
 * 以便 `setupTests.core` 使用真实 routing slice、不禁网、不装 localhost nock。
 *
 * 主 `craco test` 已 `testPathIgnorePatterns` 排除该文件；用法：`yarn test:routing:integration` 或 CI workflow。
 */
process.env.RUN_ROUTING_INTEGRATION = '1'

const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  testPathIgnorePatterns: ['e2e'],
  testMatch: ['<rootDir>/src/state/routing/useRoutingAPITrade.integration.test.tsx'],
}
