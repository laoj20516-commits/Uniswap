const { native: nativeRestrictedImports } = require('@uniswap/eslint-config/restrictedImports')

module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/native', '@uniswap/eslint-config/webPlatform'],
  ignorePatterns: ['node_modules', '.turbo', '.eslintrc.cjs', 'babel.config.cjs', 'codegen.ts'],
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    ecmaFeatures: {
      jsx: true,
    },
    ecmaVersion: 2018,
    sourceType: 'module',
  },
  overrides: [
    // Barrel files must not be named `index.ts` (see `check-file/no-index` in eslint-config/base).
    // EIP-5792 batched-call re-exports: `src/features/batchedTransactions/publicApi.ts`
    {
      files: [
        'src/components/landing/elements/index.tsx',
        'src/index.ts',
        'src/state/index.ts',
        'src/test/**',
      ],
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
            prefix: 'wallet',
          },
        ],
        '@typescript-eslint/no-restricted-imports': ['error', nativeRestrictedImports],
      },
    },
    ...require('@uniswap/eslint-config/overrides/outOfProjectJs'),
  ],
  rules: {
    'local-rules/i18n': 'error',
  },
}
