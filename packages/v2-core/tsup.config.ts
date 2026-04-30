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
    'chai',
    'mocha',
    'hardhat',
    '@nomiclabs/hardhat-ethers',
    '@nomicfoundation/hardhat-chai-matchers',
    '@nomicfoundation/hardhat-network-helpers',
    'ethers',
    'ethereumjs-util',
    'level-ws',
    'merkle-patricia-tree',
    'prettier',
    'rimraf',
    'solc',
    'ts-node',
    'uuid',
    '@types/chai',
    '@types/mocha'
  ]
}) 