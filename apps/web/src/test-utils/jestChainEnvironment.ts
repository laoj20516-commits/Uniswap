/**
 * Jest 里「链上环境」分层（与 `setupTests.core.ts` 中 `createEthersProvider` / `hooks/useEthersProvider` 的全局桩一致）。
 *
 * **完整分层说明、Anvil 固定区块、按模块 fixture 目录**：见 `src/test-fixtures/chain/README.md`。
 * **环境变量名与分层枚举**：`chainTestLayers.ts`（{@link AnvilForkEnv}、{@link chainTestLayerFromEnv}）。
 *
 * ## 默认单元测试（`yarn test` / `craco test`）
 * - 不向公链发 JSON-RPC：`createEthersProvider` 返回 `null`；`useEthersProvider` / `useEthersWeb3Provider` 返回 `undefined`，
 *   因而 `useContract` 等为 `null`，避免 wagmi viem `http` 在 jsdom 里走 `XMLHttpRequest`。
 * - 若需测连接后的 UI，在**单测文件**内 `jest.mock('hooks/useEthersProvider', …)`（见 `components/Web3Provider/index.test.tsx`）。
 *
 * ## 集成 / 真实栈（`RUN_ROUTING_INTEGRATION=1`）
 * - 配置：`apps/web/jest.config.routing-integration.cjs`；脚本：`yarn test:routing:integration`。
 * - 与 `disableNetConnect()` 的约定见 `setupTests.core.ts` 中 `routingIntegrationLive()`。
 * - 本机分叉节点（供手工或脚本连稳定 RPC）：`yarn anvil:mainnet`、`yarn anvil:base`（`scripts/run-anvil-fork.mjs`）；**固定区块**用 `ANVIL_FORK_BLOCK_NUMBER`。
 *
 * ## 包内合约桩（与 web 全局桩不同层）
 * - `packages/smart-order-router`：对 TypeChain factory 的 `jest.mock`（如 `TokenFeeDetector__factory`），见 `test/jest-setup.ts`。
 * - `packages/routing-api`：后端 Jest，独立配置，与 apps/web jsdom 无关。
 *
 * 单测需要「假合约返回值」但不必走链时，优先在目标模块侧 mock factory / hook，而不是打开全局 live chain。
 */
export function isJestChainIntegrationEnv(): boolean {
  return process.env.RUN_ROUTING_INTEGRATION === '1'
}

export { AnvilForkEnv, chainTestLayerFromEnv, JestChainIntegrationEnv } from 'test-utils/chainTestLayers'
export type { ChainTestLayer } from 'test-utils/chainTestLayers'
