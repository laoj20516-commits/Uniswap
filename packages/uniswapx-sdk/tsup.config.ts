import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  // Keep ethers / tiny-invariant external. Bundle workspace @laotl5342/* so dist/index.cjs
  // does not require() their type:module .ts entrypoints (Hardhat integration loads CJS).
  external: [
    '@ethersproject/bytes',
    '@ethersproject/keccak256',
    '@ethersproject/providers',
    '@ethersproject/strings',
    'ethers',
    'tiny-invariant',
  ],
  noExternal: ['@laotl5342/sdk-core', '@laotl5342/permit2-sdk'],
}) 