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
  external: ['@laotl5342/sdk-core', '@ethersproject/address', '@ethersproject/solidity', 'jsbi', 'tiny-invariant', 'tiny-warning']
}) 