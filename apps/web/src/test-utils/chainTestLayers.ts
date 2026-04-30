/**
 * 链上相关测试的**分层约定**（实现手段见 `test-fixtures/chain/README.md`）。
 *
 * - **L1 单元**：默认 Jest 全局桩 + 按需 `jest.mock`，不触网、不触链。
 * - **L2 真实 EVM**：本机 Anvil 分叉 + **固定区块**（`ANVIL_FORK_BLOCK_NUMBER`），再配 `RUN_ROUTING_INTEGRATION` 等跑集成。
 * - **L3 稳定离线数据**：对少量 HTTP / 应用 API 用 nock 或仓库内 JSON；JSON-RPC 优先走 L2，避免手搓大量假 calldata。
 */

/** 与 `scripts/run-anvil-fork.mjs` 一致的环境变量名（供文档与测试分支引用）。 */
export const AnvilForkEnv = {
  forkUrl: 'ANVIL_FORK_URL',
  /** 固定分叉高度，保证可重复、语义与主网该高度一致 */
  forkBlockNumber: 'ANVIL_FORK_BLOCK_NUMBER',
  anvilPath: 'ANVIL_PATH',
} as const

/** 与 `setupTests.core.ts` / `jest.config.routing-integration.cjs` 一致。 */
export const JestChainIntegrationEnv = {
  runRoutingIntegration: 'RUN_ROUTING_INTEGRATION',
} as const

export type ChainTestLayer = 'unit_mock' | 'integration_live' | 'http_fixture'

/**
 * 当前 Jest 进程的分层（粗粒度）。
 * `integration_live` 表示已关闭默认禁网/链上桩（见 `setupTests.core.ts`）；RPC 可指向本机 Anvil（`ETH_RPC_URL=http://127.0.0.1:8545`）或托管节点。
 */
export function chainTestLayerFromEnv(): ChainTestLayer {
  if (process.env[JestChainIntegrationEnv.runRoutingIntegration] === '1') {
    return 'integration_live'
  }
  return 'unit_mock'
}
