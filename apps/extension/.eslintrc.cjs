module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/extension'],
  ignorePatterns: [
    'node_modules',
    'dist',
    // Webpack extension output (background.js / ethereum.js etc.); not source — do not lint
    'dev',
    '.turbo',
    'build',
    '.eslintrc.cjs',
    'webpack.config.js',
    'webpack.dev.config.js',
    'manifest.json',
    // Jest setup is plain JS; local-rules/i18n expects type-aware @typescript-eslint/parser
    'jest-setup-after-env.js',
  ],
  parserOptions: {
    project: 'tsconfig.eslint.json',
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
      files: ['src/assets/index.ts', 'src/contentScript/index.tsx'],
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
          },
        ],
      },
    },
    {
      files: ['**/contentScript/injected.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector:
              'CallExpression[callee.object.name="logger"][callee.property.name!=/^(debug)$/]',
            message:
              'Only logger.debug is allowed in this file. Please handle errors and info logs explicitly using ErrorLog and InfoLog message passing.',
          },
        ],
      },
    },
    ...require('@uniswap/eslint-config/overrides/outOfProjectJs'),
  ],
}
