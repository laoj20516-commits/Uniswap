/* eslint-env node */
module.exports = {
  root: true,
  env: { es2020: true, node: true },
  ignorePatterns: ['node_modules', 'pkg', 'target', 'ethers-*/**', 'examples/**', 'bin/**', 'assets/**'],
  extends: ['eslint:recommended', 'prettier'],
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  rules: {
    'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  },
}