import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/**/*.ts', 'script/**/*.ts'],
  format: ['cjs'],
  target: 'es2020',
  dts: false,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  external: [
    '@graphprotocol/graph-cli',
    '@graphprotocol/graph-ts',
    '@types/fs-extra',
    '@types/node',
    '@typescript-eslint/eslint-plugin',
    '@typescript-eslint/parser',
    '@uniswap/eslint-config',
    'cross-env',
    'dotenv',
    'eslint',
    'eslint-config-prettier',
    'fs-extra',
    'mustache',
    'prettier',
    'ts-node',
    'yargs'
  ]
}) 