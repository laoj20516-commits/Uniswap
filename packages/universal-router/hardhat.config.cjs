require('@typechain/hardhat')
require('@nomiclabs/hardhat-ethers')
require('@nomicfoundation/hardhat-chai-matchers')
require('hardhat-preprocessor')
require('../../scripts/load-env-defaults.cjs')()
const fs = require('fs')

function getRemappings() {
  return fs
    .readFileSync('remappings.txt', 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.trim().split('='))
}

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
      forking: {
        url: `https://mainnet.infura.io/v3/${process.env.INFURA_API_KEY}`,
        blockNumber: 20010000,
      },
    },
    mainnet: {
      url: `https://mainnet.infura.io/v3/${process.env.INFURA_API_KEY}`,
    },
    ropsten: {
      url: `https://ropsten.infura.io/v3/${process.env.INFURA_API_KEY}`,
    },
    rinkeby: {
      url: `https://rinkeby.infura.io/v3/${process.env.INFURA_API_KEY}`,
    },
    goerli: {
      url: `https://goerli.infura.io/v3/${process.env.INFURA_API_KEY}`,
    },
    kovan: {
      url: `https://kovan.infura.io/v3/${process.env.INFURA_API_KEY}`,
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
      url: `https://polygon-mainnet.infura.io/v3/${process.env.INFURA_API_KEY}`,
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
          optimizer: { enabled: true, runs: 1 },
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
    timeout: 60000,
  },
}
