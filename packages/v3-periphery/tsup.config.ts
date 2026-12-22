import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['test/**/*.ts'],
  format: ['cjs'],
  target: 'es2020',
  dts: false,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  external: [
    'hardhat',
    '@nomiclabs/hardhat-ethers',
    '@nomiclabs/hardhat-etherscan',
    '@nomicfoundation/hardhat-chai-matchers',
    '@nomicfoundation/hardhat-network-helpers',
    '@defi-wonderland/smock',
    '@typechain/ethers-v5',
    '@types/chai',
    '@types/mocha',
    'chai',
    'decimal.js',
    'ethers',
    '@typechain/hardhat',
    'hardhat-watcher',
    'is-svg',
    'mocha',
    'mocha-chai-jest-snapshot',
    'prettier',
    'prettier-plugin-solidity',
    'solhint',
    'solhint-plugin-prettier',
    'ts-generator',
    'ts-node',
    'typechain'
  ],
  noExternal: [
    '@laotl5342/lib',
    '@laotl5342/v2-core',
    '@laotl5342/v3-core',
    '@openzeppelin/contracts',
    'base64-sol'
  ]
}) 