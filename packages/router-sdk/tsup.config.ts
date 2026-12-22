import { defineConfig } from 'tsup'

export default defineConfig({
  // Production library entry only (tests run from src via Jest/ts-jest, same as v3-sdk).
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  tsconfig: 'tsconfig.build.json',
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  // Official Uniswap/sdks router-sdk keeps @uniswap/swap-router-contracts as a runtime
  // dependency (tsc emit, never bundled). Bundling it pulled @laotl5342/ethers-lib-utils
  // re-exports and triggered false esbuild unused-import warnings for AbiCoder/keccak256.
  external: [
    '@laotl5342/sdk-core',
    '@laotl5342/v2-sdk',
    '@laotl5342/v3-sdk',
    '@laotl5342/swap-router-contracts',
    '@laotl5342/swap-router-contracts/contractEncoding',
    '@uniswap/v4-sdk',
    '@ethersproject/abi',
    '@ethersproject/solidity',
    'jsbi',
    'tiny-invariant',
  ],
})
