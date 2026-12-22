import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  target: 'es2020',
  dts: false,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  external: [
    'chai',
    'mocha',
    '@ethereum-waffle/chai',
    '@ethereum-waffle/provider',
    'prettier',
    'prettier-plugin-solidity',
    'rimraf',
    'solc',
    'solhint-plugin-prettier',
    'ts-node',
    '@types/chai',
    '@types/mocha'
  ]
}) 