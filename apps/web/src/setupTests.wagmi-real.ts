/* eslint-env node */
/* eslint-disable no-console */
/**
 * 仅由 `jest.config.wagmi-connectors-real.cjs` 加载：与 `setupTests.ts` 相同 harness，但 **不** 加载
 * `setupTests.wagmiConnectorsStub`，因此 `wagmiConfig` 使用真实的 `wagmi/connectors`（WalletConnect、Coinbase SDK 等）。
 *
 * 用例文件命名：`*.wagmi-connectors.test.ts(x)`；主 `craco test` / 默认 Jest 已 `testPathIgnorePatterns` 排除，避免双跑。
 *
 * 用法：`yarn workspace @uniswap/interface test:wagmi-connectors` 或
 * `npx jest --config=jest.config.wagmi-connectors-real.cjs --runInBand`
 */
import './setupTests.core'
