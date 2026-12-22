const path = require('path')

require('@nomiclabs/hardhat-ethers');

require('./scripts/load-package-env.cjs')(__dirname)
require('./scripts/load-monorepo-env.cjs')()

const { getPinnedMainnetBlock } = require('../../scripts/read-mainnet-fork-block.cjs')

const forkBlock = getPinnedMainnetBlock()
const mainnetFork = {
  url: `${process.env.JSON_RPC_PROVIDER}`,
  ...(forkBlock != null ? { blockNumber: forkBlock } : {}),
}

// Fork 磁盘缓存在 `cache/hardhat-network-fork/`（其下常有 `rpc_cache/<节点主机名>/<chainId>/*.json`）；`rpc_cache/tmp` 可能为空，与日志无关。
module.exports = {
  paths: {
    cache: path.join(__dirname, 'cache'),
    artifacts: path.join(__dirname, 'artifacts'),
  },
  networks: {
    hardhat: {
      chainId: 1,
      blockGasLimit: 150_000_000,
      forking: mainnetFork,
      accounts: {
        count: 2,
      },
    },
  },
};
