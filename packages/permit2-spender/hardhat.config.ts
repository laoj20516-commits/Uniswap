import { HardhatUserConfig } from 'hardhat/config'
import '@nomicfoundation/hardhat-ethers'
import * as dotenv from 'dotenv'
import * as path from 'path'

dotenv.config({ path: path.resolve(__dirname, '../../.env.defaults') })
dotenv.config({ path: path.resolve(__dirname, '../../.env') })
dotenv.config({ path: path.resolve(__dirname, '.env') })

const PERMIT2_MAINNET = '0x000000000022D473030F116dDEE9F6B43aC78BA3'

function resolveForkUrl(): string | undefined {
  return (
    process.env.ETH_RPC_URL ||
    process.env.MAINNET_RPC_URL ||
    process.env.REACT_APP_RPC_URL_1 ||
    process.env.REACT_APP_MAINNET_RPC_URL ||
    (process.env.REACT_APP_INFURA_KEY
      ? `https://mainnet.infura.io/v3/${process.env.REACT_APP_INFURA_KEY}`
      : undefined)
  )
}

const forkUrl = resolveForkUrl()
const forkBlock = process.env.FORK_BLOCK_NUMBER
  ? parseInt(process.env.FORK_BLOCK_NUMBER, 10)
  : undefined

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  paths: {
    sources: './contracts',
    artifacts: './artifacts',
    cache: './cache',
  },
  networks: {
    hardhat: {
      chainId: 1,
      forking: forkUrl
        ? {
            url: forkUrl,
            blockNumber: forkBlock,
            enabled: true,
          }
        : undefined,
    },
    localhost: {
      url: process.env.LOCALHOST_RPC_URL ?? 'http://127.0.0.1:8545',
      chainId: 1,
    },
  },
}

export default config
export { PERMIT2_MAINNET }
