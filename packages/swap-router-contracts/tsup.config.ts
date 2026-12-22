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
    '@nomicfoundation/hardhat-ethers',
    '@nomicfoundation/hardhat-toolbox',
    'ethers',
    'chai',
    'mocha',
    '@laotl5342/ethers-v6-lib-utils',
    'decimal.js',
    'is-svg',
    'mocha-chai-jest-snapshot',
    'prettier',
    'prettier-plugin-solidity',
    'solc',
    'solhint',
    'solhint-plugin-prettier',
    'ts-generator',
    'ts-node',
    'typechain',
    '@typechain/ethers-v6',
    '@types/chai',
    '@types/mocha'
  ],
  noExternal: [
    '@laotl5342/v2-core',
    '@laotl5342/v3-core',
    '@laotl5342/v3-periphery',
    '@openzeppelin/contracts'
  ]
}) 