module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/native', '@uniswap/eslint-config/webPlatform'],
  ignorePatterns: [
    'node_modules',
    '.turbo',
    'dist',
    '.eslintrc.cjs',
    'codegen.ts',
    'jest-setup.js',
    'jest-package-mocks.cjs',
    'jest.config.js',
    'jest.config.cjs',
    'jest.open-handles.config.cjs',
    'scripts/*.cjs',
    'src/time/connect-rpc-timeout-constants.js',
  ],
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
    {
      files: [
        'src/index.ts',
        'src/e2e/index.ts',
        'src/environment/index.ts',
        'src/platform/*',
        'src/addresses/*',
        'src/errors/*',
        'src/platform/*',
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
            prefix: 'utilities',
          },
        ],
      },
    },
  ],
  rules: {
    'local-rules/i18n': 'error',
  },
}
