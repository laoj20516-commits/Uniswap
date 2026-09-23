// Load monorepo FORK_URL / ANVIL_FORK_URL before Hardhat reads networks.
require('./scripts/resolve-fork-env.cjs')

const forkUrl = process.env.FORK_URL

export default {
  networks: {
    hardhat: {
      allowUnlimitedContractSize: false,
      chainId: 1,
      ...(forkUrl
        ? {
            forking: {
              url: forkUrl,
              blockNumber: 15360000,
            },
          }
        : {}),
    },
  },
  mocha: {
    timeout: 100000,
  },
}
