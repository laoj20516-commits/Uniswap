import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  tsconfig: 'tsconfig.build.json',
  dts: {
    resolve: true,
    compilerOptions: {
      moduleResolution: 'bundler',
      module: 'ESNext',
    },
  },
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  // Keep ethers / tiny-invariant external. Bundle @laotl5342/sdk-core so dist CJS 不直接 require 其 ESM 入口。
  // @laotl5342/permit2-sdk 必须 external：若 noExternal 打进包，esbuild 会读其 dist/index.js，与 permit2#build 的 clean 并行时竞态缺失。
  external: [
    '@ethersproject/bytes',
    '@ethersproject/keccak256',
    '@ethersproject/providers',
    '@ethersproject/strings',
    'ethers',
    'tiny-invariant',
    '@laotl5342/permit2-sdk',
  ],
  noExternal: ['@laotl5342/sdk-core'],
}) 