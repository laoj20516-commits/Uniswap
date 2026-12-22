/* eslint-env node */
import { ChainId } from '@uniswap/sdk-core'

/* eslint-env node */
// Load environment variables from .env.defaults (shared config)
require('dotenv').config({ path: '../../.env.defaults' })

const ORIGIN = process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://localhost:3000'
const forkingConfig = {
  httpHeaders: {
    Origin: ORIGIN, // infura allowlists requests by origin
  },
}

function resolveMainnetRpcUrl() {
  return (
    process.env.ETH_RPC_URL ||
    process.env.MAINNET_RPC_URL ||
    process.env.REACT_APP_RPC_URL_1 ||
    process.env.REACT_APP_MAINNET_RPC_URL ||
    `https://mainnet.infura.io/v3/${process.env.REACT_APP_INFURA_KEY}`
  )
}

const forks = {
  [ChainId.MAINNET]: {
    url: resolveMainnetRpcUrl(),
    ...forkingConfig,
  },
  [ChainId.POLYGON]: {
    url: `https://polygon-mainnet.infura.io/v3/${process.env.REACT_APP_INFURA_KEY}`,
    ...forkingConfig,
  },
  [ChainId.OPTIMISM]: {
    url: `https://optimism-mainnet.infura.io/v3/${process.env.REACT_APP_INFURA_KEY}`,
    ...forkingConfig,
  },
}

module.exports = {
  forks,
  networks: {
    hardhat: {
      loggingEnabled: !process.env.CI,
      chainId: ChainId.MAINNET,
      forking: forks[ChainId.MAINNET],
      accounts: {
        count: 2,
      },
      mining: {
        auto: true, // automine to make tests easier to write.
        interval: 0, // do not interval mine so that tests remain deterministic
      },
    },
  },
}
