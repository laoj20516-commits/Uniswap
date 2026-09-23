/* eslint-env node */
/** Lightweight Node ESLint for forge helper scripts (.cjs only; no TypeScript surface). */
module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'script',
  },
  extends: ['eslint:recommended', 'prettier'],
  ignorePatterns: [
    'node_modules',
    'lib',
    'out',
    'cache',
    'broadcast',
    'src',
    'test',
    'script',
  ],
  rules: {
    'no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
  },
}
