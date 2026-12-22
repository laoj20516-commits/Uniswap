/* eslint-env node */
/**
 * Opt-in：加载真实 `wagmi/connectors`（不经过 `setupTests.wagmiConnectorsStub`）。
 * 用例命名 `*.wagmi-connectors.test.ts(x)`；主 `craco test` 已排除，避免与默认 harness 双跑。
 *
 * 用法：`yarn test:wagmi-connectors` 或
 * `npx jest --config=jest.config.wagmi-connectors-real.cjs --runInBand`
 */
const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  /**
   * 主配置里 `transformIgnorePatterns: ['d3-array']` 会让 **绝大部分** `node_modules` 被 SWC 转译（以便 ESM 包如 expo）。
   * `whatwg-url` 被转译会破坏其 `async function*` / Iterator 初始化（WalletConnect → node-fetch）。
   * 此处仅将少数依赖排除在转译之外，其余行为与主配置一致。
   */
  transformIgnorePatterns: [
    '[/\\\\]node_modules[/\\\\]whatwg-url[/\\\\]',
    'd3-array',
  ],
  testPathIgnorePatterns: ['e2e'],
  setupFilesAfterEnv: ['<rootDir>/src/setupTests.wagmi-real.ts'],
  testMatch: [
    '<rootDir>/src/**/*.wagmi-connectors.test.ts',
    '<rootDir>/src/**/*.wagmi-connectors.test.tsx',
  ],
}
