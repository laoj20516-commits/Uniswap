import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  // resolve: true inlines dependency .d.ts (e.g. web3) and can corrupt output (e.g. `export` → `port`).
  dts: { resolve: false, compilerOptions: { skipLibCheck: true } },
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  external: [
    '@laotl5342/sdk-core',
    '@laotl5342/token-lists',
    '@arbitrum/sdk',
    'axios',
    'ethers',
    'lodash',
    'lodash-es',
    'web3',
    'dotenv'
  ]
})
