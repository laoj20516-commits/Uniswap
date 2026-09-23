/* eslint-env node */
/**
 * 仅跑 `usePositionTokenURI.anvil.integration.test.ts`：需本机 **已启动** pinned Anvil 主网分叉（默认 `127.0.0.1:8545`）。
 *
 * 用法：`yarn anvil:mainnet:pinned` 后另开终端 `yarn test:position-token-uri:anvil`
 *（脚本会设 `RUN_POSITION_TOKEN_URI_ANVIL=1`、`REACT_APP_LOCAL_ANVIL_FORK=true` 等，与 `setupTests.core` 中 `jestLiveRpcNetworking()` 对齐）。
 *
 * 主 `craco test` 已通过 `testPathIgnorePatterns` 排除该文件。
 */
process.env.RUN_POSITION_TOKEN_URI_ANVIL = '1'
process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
process.env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
/** 与 `rpcUrls.jestAnvilRpcOnly` 一致：不向 Infura 等追加 fallback，避免 jsdom XHR 刷 AggregateError 触发 jest-fail-on-console。 */
process.env.JEST_ANVIL_RPC_ONLY = '1'

const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  testPathIgnorePatterns: ['e2e'],
  testMatch: ['<rootDir>/src/hooks/usePositionTokenURI.anvil.integration.test.ts'],
}
