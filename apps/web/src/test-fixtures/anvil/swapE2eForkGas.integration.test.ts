/**
 * Optional gas regression for Swap E2E wallet prep + fork warmup on **local Anvil mainnet fork**.
 *
 * Not in default `yarn test` — run via `yarn test:swap-e2e-fork-gas` after `yarn anvil:mainnet:pinned`.
 * Snapshots: `@laotl5342/snapshot-gas-cost` shape via `snapshotGasCostJest.ts` (Jest-native).
 */
/* eslint-disable jest/expect-expect -- snapshotGasCostJest asserts via toMatchSnapshot inside helper */
import snapshotGasCost from 'test-fixtures/anvil/snapshotGasCostJest'
import { warmAnvilForkForSwapE2e } from 'test-fixtures/anvil/forkWarmup'
import {
  assertAnvilMainnetFork,
  depositWethOnAnvilForGas,
  executeUniversalRouterEthToUsdcExactIn,
  resolveSwapE2eForkGasRpcUrl,
  withdrawWethOnAnvilForGas,
} from 'test-fixtures/anvil/swapE2eForkGasHelpers'
import { ensureAnvilTestWalletsPrepared } from 'test-fixtures/anvil/testWallet'

const describeForkGas = process.env.RUN_SWAP_E2E_FORK_GAS === '1' ? describe : describe.skip

describeForkGas('Swap E2E fork gas (local Anvil)', () => {
  const rpcHttpUrl = resolveSwapE2eForkGasRpcUrl()

  beforeAll(async () => {
    await assertAnvilMainnetFork(rpcHttpUrl)
  }, 30_000)

  beforeEach(async () => {
    await ensureAnvilTestWalletsPrepared(rpcHttpUrl)
    await warmAnvilForkForSwapE2e(rpcHttpUrl)
  }, 120_000)

  it('gas: WETH deposit 0.01 ETH (wrap E2E parity)', async () => {
    await snapshotGasCost(await depositWethOnAnvilForGas(rpcHttpUrl, '0.01'))
  })

  it('gas: WETH withdraw 0.01 ETH (unwrap E2E parity)', async () => {
    await snapshotGasCost(await withdrawWethOnAnvilForGas(rpcHttpUrl, '0.01'))
  })

  it('gas: ETH→USDC Universal Router exactIn 0.01 ETH after fork warmup', async () => {
    await snapshotGasCost(await executeUniversalRouterEthToUsdcExactIn(rpcHttpUrl, '0.01'))
  })
})
