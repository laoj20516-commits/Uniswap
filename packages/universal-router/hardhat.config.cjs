/* eslint-env node */
const fs = require('fs')
const { applyHardhatEnv, resolveMainnetRpcUrl } = require('./scripts/resolve-hardhat-env.cjs')
const { UR_MAINNET_FORK_BLOCK } = require('./scripts/ur-fork-block.cjs')

applyHardhatEnv()

require('@typechain/hardhat')
require('@nomiclabs/hardhat-ethers')
require('@nomicfoundation/hardhat-chai-matchers')
require('hardhat-preprocessor')

function getRemappings() {
  return fs
    .readFileSync('remappings.txt', 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.trim().split('='))
}

const mainnetForkUrl = resolveMainnetRpcUrl()
const { readTrack } = require('./scripts/ur-sync-track.cjs')
const urTrack = readTrack()?.track ?? 'mainnet'
// Upstream UR (RouteSigner + ChainedActions + PermissionedV4) exceeds EIP-170 at high runs;
// official hardhat/foundry use runs=1. Mainnet pin keeps 44444444 for bytecode verify.
const urOptimizerRuns = urTrack === 'upstream' ? 1 : 44444444

module.exports = {
  typechain: {
    outDir: 'typechain',
    target: 'ethers-v5',
  },
  paths: {
    sources: './contracts',
  },
  preprocess: {
    eachLine: () => ({
      transform: (line) => {
        for (const [find, replace] of getRemappings()) {
          if (line.includes(find)) {
            return line.replace(find, replace)
          }
        }
        return line
      },
    }),
  },
  networks: {
    hardhat: {
      allowUnlimitedContractSize: false,
      chainId: 1,
      loggingEnabled: !process.env.CI,
      ...(mainnetForkUrl
        ? {
            forking: {
              url: mainnetForkUrl,
              blockNumber: UR_MAINNET_FORK_BLOCK,
            },
          }
        : {}),
    },
    mainnet: {
      url: mainnetForkUrl || `https://mainnet.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    ropsten: {
      url: `https://ropsten.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    rinkeby: {
      url: `https://rinkeby.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    goerli: {
      url: `https://goerli.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    kovan: {
      url: `https://kovan.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    arbitrumRinkeby: {
      url: 'https://rinkeby.arbitrum.io/rpc',
    },
    arbitrum: {
      url: 'https://arb1.arbitrum.io/rpc',
    },
    optimismKovan: {
      url: 'https://kovan.optimism.io',
    },
    optimism: {
      url: 'https://mainnet.optimism.io',
    },
    polygon: {
      url: `https://polygon-mainnet.infura.io/v3/${process.env.INFURA_API_KEY || ''}`,
    },
    base: {
      url: 'https://developer-access-mainnet.base.org',
    },
    baseGoerli: {
      url: 'https://goerli.base.org',
    },
  },
  namedAccounts: {
    deployer: 0,
  },
  solidity: {
    compilers: [
      {
        version: '0.8.26',
        settings: {
          viaIR: true,
          evmVersion: 'cancun',
          // Mainnet pin: 44444444 (bytecode verify). Upstream track: 1 (EIP-170 / official UR main).
          optimizer: { enabled: true, runs: urOptimizerRuns },
          metadata: { bytecodeHash: 'none' },
        },
      },
      {
        version: '0.7.6',
        settings: {
          optimizer: { enabled: true, runs: 1 },
          metadata: { bytecodeHash: 'none' },
        },
      },
    ],
  },
  mocha: {
    timeout: Number(process.env.MOCHA_TIMEOUT || (process.env.CI ? 180_000 : 60_000)),
    require: ['./test/hardhat-test-setup.cjs'],
    spec: process.env.UR_HARDHAT_SPEC_LIST
      ? process.env.UR_HARDHAT_SPEC_LIST.split(',')
      : ['test/**/*.test.ts'],
  },
}
