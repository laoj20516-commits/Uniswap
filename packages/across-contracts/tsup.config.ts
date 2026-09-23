import { defineConfig } from 'tsup'

export default defineConfig({
  tsconfig: 'tsconfig.build.json',
  entry: ['src/spokePoolAddresses.ts', 'src/contractEncoding.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  loader: {
    '.json': 'json',
  },
  external: ['@laotl5342/ethers-lib-utils'],
})
