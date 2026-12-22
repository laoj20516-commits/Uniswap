import { defineConfig } from 'tsup'

/**
 * Dual CJS+ESM build so CJS consumers (e.g. swap-router-contracts `dist/*.js`
 * required by oclif CLI) can `require('@laotl5342/ethers-lib-utils')`.
 * @see https://nodejs.org/api/packages.html#dual-commonjses-module-packages
 */
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: {
    resolve: true,
    compilerOptions: {
      composite: false,
      incremental: false,
    },
  },
  tsconfig: 'tsconfig.build.json',
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  external: [
    '@ethersproject/abi',
    '@ethersproject/address',
    '@ethersproject/bytes',
    '@ethersproject/hash',
    '@ethersproject/hdnode',
    '@ethersproject/keccak256',
    '@ethersproject/properties',
    '@ethersproject/signing-key',
    '@ethersproject/solidity',
    '@ethersproject/strings',
    '@ethersproject/transactions',
    '@ethersproject/units',
  ],
})
