const path = require('path')

require('@nomiclabs/hardhat-ethers')

require('./scripts/load-package-env.cjs')(__dirname)
require('./scripts/load-monorepo-env.cjs')()

const { getPinnedMainnetBlock } = require('../../scripts/read-mainnet-fork-block.cjs')

/**
 * Archive JSON-RPC for Hardhat forking — same resolution as Uniswap integ /
 * `scripts/run-integ-shards.mjs` (official path: Hardhat + archive, not tip Anvil).
 */
const archiveRpcUrl =
  process.env.JSON_RPC_PROVIDER ||
  process.env.MAINNET_RPC_URL ||
  process.env.ETH_RPC_URL ||
  process.env.REACT_APP_MAINNET_RPC_URL ||
  ''

if (!archiveRpcUrl) {
  console.warn(
    '[hardhat.config] No archive RPC URL (JSON_RPC_PROVIDER / MAINNET_RPC_URL / ETH_RPC_URL). Forking will fail.'
  )
}

if (!process.env.JSON_RPC_PROVIDER && archiveRpcUrl) {
  process.env.JSON_RPC_PROVIDER = archiveRpcUrl
}

const forkBlock = getPinnedMainnetBlock()
const mainnetFork = {
  url: archiveRpcUrl,
  ...(forkBlock != null ? { blockNumber: forkBlock } : {}),
}

/**
 * Hardhat Network for SOR integ (see Uniswap smart-order-router README):
 *
 * - `blockGasLimit: 150_000_000` — Infura-class eth_call gas budget so default
 *   BATCH_PARAMS (`210 * 705_000 ≈ 148M`) fit. Applied to **newly mined** blocks;
 *   after `hardhat.fork`, call `evm_mine` once (see `applySorIntegEthCallGasLimit`).
 * - `hardfork: 'cancun'` — integ `FORK_BLOCK` (20444945) is Cancun-era mainnet.
 *   Hardhat 2.28 defaults to Osaka, which enables EIP-7825 tx gas cap (16_777_216)
 *   and breaks large quote multicalls with ProviderGasError. Cancun matches the fork.
 *
 * Fork disk cache: `cache/hardhat-network-fork/` (under `rpc_cache/<host>/<chainId>/`).
 */
module.exports = {
  paths: {
    cache: path.join(__dirname, 'cache'),
    artifacts: path.join(__dirname, 'artifacts'),
  },
  networks: {
    hardhat: {
      chainId: 1,
      hardfork: 'cancun',
      blockGasLimit: 150_000_000,
      forking: mainnetFork,
      accounts: {
        count: 2,
      },
    },
  },
}
