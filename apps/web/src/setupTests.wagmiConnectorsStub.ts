/* eslint-env node */
/**
 * 默认 Jest 使用的 `wagmi/connectors` 轻量替身（在 `setupTests.ts` 中于 `setupTests.core` **之前** import），
 * 避免在 Node 里加载 WalletConnect / `@coinbase/wallet-sdk` / node-fetch→whatwg-url 链（历史上会触发 `getPrototypeOf` 等问题）。
 *
 * **真实 connector 工厂**：见 opt-in `jest.config.wagmi-connectors-real.cjs` + `setupTests.wagmi-real.ts`（不 import 本文件）。
 *
 * Stub 的 `id` / 行为须与 `@wagmi/connectors` 及 `CONNECTION_PROVIDER_IDS` 对齐（见 `jestWagmiConnectorStub.ts`）。
 */
jest.mock('wagmi/connectors', () => {
  const {
    jestInjectedConnector,
    jestWalletConnectConnector,
    jestCoinbaseWalletConnector,
    jestSafeConnector,
    jestMockConnector,
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factory; path resolved like other test-utils requires
  } = require('./test-utils/jestWagmiConnectorStub')
  return {
    injected: jestInjectedConnector,
    walletConnect: jestWalletConnectConnector,
    coinbaseWallet: jestCoinbaseWalletConnector,
    safe: jestSafeConnector,
    mock: jestMockConnector,
  }
})
