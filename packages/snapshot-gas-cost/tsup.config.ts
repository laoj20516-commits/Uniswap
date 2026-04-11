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
  external: [
    '@ethersproject/abstract-provider',
    '@ethersproject/contracts',
    'chai',
    'mocha',
    'mocha-chai-jest-snapshot'
  ]
}) 