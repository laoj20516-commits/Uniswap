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
    '@typechain/ethers-v5',
    '@types/chai',
    '@types/mocha',
    'chai',
    'decimal.js',
    'ethers',
    '@typechain/hardhat',
    'mocha',
    'mocha-chai-jest-snapshot',
    'prettier',
    'prettier-plugin-solidity',
    'solhint',
    'solhint-plugin-prettier',
    'ts-generator',
    'ts-node',
    'typechain'
  ]
}) 