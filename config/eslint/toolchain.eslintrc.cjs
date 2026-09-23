/* eslint-env node */
/**
 * Shared ESLint preset for monorepo config/ tooling (Jest presets, babel helpers,
 * hardhat helpers, clash-verge sync scripts, webpack aliases, …).
 *
 * Consumers:
 * - config/.eslintrc.cjs (directory root for the whole config/ tree)
 * - config/toolchain workspace (yarn workspace config-toolchain lint)
 *
 * Extends @uniswap/eslint-config/node (CLI / Node tooling). Pure CJS/MJS surface —
 * no typed parserOptions.project (unlike backend TypeScript sources).
 */
'use strict'

require('@uniswap/eslint-config/load')

module.exports = {
  extends: ['@uniswap/eslint-config/node'],
  ignorePatterns: [
    'node_modules/',
    '.turbo/',
    '.jest-cache/',
    'coverage/',
    'dist/',
    'build/',
    // Clash Verge profile dumps / generated script blobs (not first-party source)
    'clash-verge-rev/profiles/**',
    // Env templates are not JS modules
    'env/**',
    // JSON-only workspace
    'tsconfig/**',
    // Typed mock stub — keep out of Node CJS lint surface (no config tsproject)
    '**/*.ts',
    '**/*.tsx',
  ],
  rules: {
    // Config helpers are Node scripts; console is intentional for CLI / sync tools
    'no-console': 'off',
    // Many preset entry files are conventionally named index-style barrels or jest-preset
    'check-file/no-index': 'off',
    // Tooling frequently uses dynamic paths / regex from disk
    'security/detect-non-literal-regexp': 'off',
    'security/detect-child-process': 'off',
    // Align unused-arg convention with @typescript-eslint (allow _prefix)
    'no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
  },
  overrides: [
    {
      // Jest preset setup patches browser globals when present (jsdom / RN web)
      files: [
        'jest-presets/jest/setup.js',
        'jest-presets/jest/tanstack-query-notify-manager-act.cjs',
      ],
      env: {
        browser: true,
        node: true,
        jest: true,
        'jest/globals': true,
      },
      rules: {
        'no-restricted-globals': 'off',
      },
    },
    {
      files: ['**/*.cjs', '**/*.js'],
      parser: 'espree',
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'script',
      },
      env: {
        node: true,
        es2022: true,
        jest: true,
        'jest/globals': true,
      },
      rules: {
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-require-imports': 'off',
        'no-unused-vars': [
          'error',
          {
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            caughtErrorsIgnorePattern: '^_',
          },
        ],
      },
    },
    {
      files: ['**/*.mjs'],
      parser: 'espree',
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: {
        node: true,
        es2022: true,
        jest: true,
        'jest/globals': true,
      },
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
    },
    {
      files: ['**/*.test.cjs', '**/*.test.mjs', '**/*.test.js', '**/*.integration.test.cjs'],
      env: {
        jest: true,
        'jest/globals': true,
        node: true,
      },
      extends: ['plugin:jest/recommended'],
      plugins: ['jest'],
      rules: {
        'jest/expect-expect': 'off',
      },
    },
  ],
}
