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
  // ESM as .mjs so we can omit package "type":"module" and use Mocha+ts-node for tests.
  outExtension({ format }) {
    return { js: format === 'esm' ? '.mjs' : '.cjs' }
  },
  external: [
    '@ethersproject/abstract-provider',
    '@ethersproject/bignumber',
    '@ethersproject/contracts',
    'chai',
    'mocha',
    'mocha-chai-jest-snapshot'
  ]
}) 