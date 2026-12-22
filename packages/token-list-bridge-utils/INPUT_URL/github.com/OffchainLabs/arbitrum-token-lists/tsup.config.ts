import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  banner: { js: '#!/usr/bin/env node\n' },
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  external: [
    '@arbitrum/sdk',
    '@uniswap/token-lists',
    'ajv',
    'ajv-formats',
    'axios',
    'axios-retry',
    'better-ajv-errors',
    'dotenv',
    'dotenv-expand',
    'graphql',
    'graphql-request',
    'yargs'
  ]
})
