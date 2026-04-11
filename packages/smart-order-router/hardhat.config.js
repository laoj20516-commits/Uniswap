require('@nomiclabs/hardhat-ethers');

require('./scripts/load-package-env.cjs')(__dirname)
require('./scripts/load-monorepo-env.cjs')()

const { getPinnedMainnetBlock } = require('../../scripts/read-mainnet-fork-block.cjs')

const forkBlock = getPinnedMainnetBlock()
const mainnetFork = {
  url: `${process.env.JSON_RPC_PROVIDER}`,
  ...(forkBlock != null ? { blockNumber: forkBlock } : {}),
}

module.exports = {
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
