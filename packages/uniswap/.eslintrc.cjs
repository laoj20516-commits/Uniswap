module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/native', '@uniswap/eslint-config/webPlatform'],
  ignorePatterns: ['node_modules', '.turbo', '.eslintrc.cjs', 'codegen.ts'],
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    ecmaFeatures: {
      jsx: true,
    },
    ecmaVersion: 2018,
    sourceType: 'module',
  },
  rules: {
    'local-rules/i18n': 'error',
  },
  overrides: [
    {
      files: [
        'src/index.ts',
        'src/features/telemetry/constants/index.ts',
        'src/i18n/index.ts',
        // Upstream web entry (exact alias `uniswap/src/i18n` → this file); middle ext still counts as "index".
        'src/i18n/index.web-app.ts',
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
            prefix: 'uniswap',
          },
        ],
      },
    },
    {
      files: ['**/features/gating/flags.ts'],
      rules: {
        'local-rules/custom-map-sort': 'error',
      },
    },
    ...require('@uniswap/eslint-config/overrides/outOfProjectJs'),
  ],
}
