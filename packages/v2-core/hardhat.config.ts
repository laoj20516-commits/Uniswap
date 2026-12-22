import type { HardhatUserConfig } from 'hardhat/config'

import '@nomiclabs/hardhat-ethers'
import '@nomicfoundation/hardhat-chai-matchers'

import { HARDHAT_TEST_MNEMONIC } from './hardhat.constants'

/**
 * 替代 `waffle compile`：不再拉取 ganache-core / 旧 ethereum-waffle 运行时，避免 Node 内置 punycode 弃用告警。
 * 测试网络与旧 MockProvider 对齐：chainId 1、istanbul、同一助记词。
 */
const config: HardhatUserConfig = {
  solidity: {
    version: '0.5.16',
    settings: {
      optimizer: { enabled: true, runs: 999999 },
      evmVersion: 'istanbul',
      // solc 0.5.x 不接受 settings.metadata.bytecodeHash（会报 Unknown key）；0.6+ 才支持。
    },
  },
  paths: {
    sources: './contracts',
    tests: './test',
    artifacts: './artifacts',
    cache: './cache',
  },
  networks: {
    hardhat: {
      chainId: 1,
      hardfork: 'istanbul',
      gas: 9999999,
      blockGasLimit: 9999999,
      accounts: {
        mnemonic: HARDHAT_TEST_MNEMONIC,
        count: 20,
      },
    },
  },
  mocha: {
    timeout: 120000,
  },
}

export default config
