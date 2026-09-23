/* eslint-env node */
/** Shared ESLint preset for small TypeScript SDK packages under packages/. */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  env: { es6: true, node: true },
  ignorePatterns: ['node_modules', 'dist', 'build', 'coverage', 'cdk.out'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'prettier',
  ],
  rules: {
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/prefer-as-const': 'off',
    '@typescript-eslint/triple-slash-reference': 'off',
    '@typescript-eslint/no-empty-object-type': 'off',
    '@typescript-eslint/no-unused-expressions': 'off',
    '@typescript-eslint/ban-ts-comment': 'off',
    '@typescript-eslint/no-wrapper-object-types': 'off',
    'prefer-const': 'off',
    'no-extra-boolean-cast': 'off',
    'no-constant-condition': 'off',
    'no-case-declarations': 'off',
    'no-fallthrough': 'off',
    'no-loss-of-precision': 'off',
    '@typescript-eslint/no-unused-vars': [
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
      files: ['**/*.test.ts', '**/*.test.tsx'],
      env: { jest: true },
    },
    {
      // Not part of the package TS program. Typed `parserOptions.project` errors if these stay included.
      files: [
        '**/*.{cjs,mjs,js}',
        'scripts/**',
        'hardhat.config.*',
        '**/*.d.ts',
        'test-d/**',
        'integration/**',
        'test/integration-tests/**',
        'test-integration/**',
      ],
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: { node: true, es2022: true },
    },
    {
      files: ['**/*.test.cjs', 'test/**/*.cjs', '**/*.cjs', '**/*.mjs'],
      parser: 'espree',
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: { mocha: true, node: true, jest: true },
      rules: {
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-require-imports': 'off',
      },
    },
  ],
}
