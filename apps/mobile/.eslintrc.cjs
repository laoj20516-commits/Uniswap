/* eslint-env node */
module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/mobile'],
  env: {
    es2020: true,
  },
  ignorePatterns: ['.storybook/storybook.requires.ts'],
  parserOptions: {
    project: 'tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
    ecmaFeatures: {
      jsx: true,
    },
    // `globalThis` is part of ES2020 and is used by production-parity Jest setup.
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  overrides: [
    {
      files: ['index.js', 'src/index.ts', 'src/polyfills/index.ts', 'src/test/fixtures/*'],
      rules: {
        'check-file/no-index': 'off',
      },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      rules: {
        'no-relative-import-paths/no-relative-import-paths': [
          'error',
          {
            allowSameFolder: false,
            prefix: 'src',
          },
        ],
      },
    },
    ...require('@uniswap/eslint-config/overrides/outOfProjectJs'),
  ],
  rules: {
    'local-rules/i18n': 'error',
    'local-rules/no-redux-modals': 'error',
  },
}
