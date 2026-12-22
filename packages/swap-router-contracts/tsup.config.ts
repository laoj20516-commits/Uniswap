import { defineConfig } from 'tsup'

/**
 * Library build only — Hardhat runs tests from `test/` (same as upstream Uniswap
 * swap-router-contracts). Do not bundle specs into `dist/`.
 */
export default defineConfig({
  tsconfig: 'tsconfig.build.json',
  entry: ['src/contractEncoding.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  minify: false,
  loader: {
    '.json': 'json',
  },
  external: [
    'hardhat',
    '@nomicfoundation/hardhat-ethers',
    '@nomicfoundation/hardhat-toolbox',
    'ethers',
    '@laotl5342/ethers-v6-lib-utils',
    '@laotl5342/ethers-lib-utils',
    '@laotl5342/sdk-core',
    '@ethersproject/abi',
  ],
})
