/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: './tsconfig.json',
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint'],
  env: {
    node: true,
    es6: true,
    mocha: true,
  },
  ignorePatterns: [
    'dist/**',
    'node_modules/**',
    'coverage/**',
    'artifacts/**',
    'cache/**',
    'typechain-types/**',
    'types/generated/**',
    'scripts/dev/vendor/**',
    '**/*.sol',
  ],
  rules: {
    'no-var': 'error',
    'prefer-const': 'error',
    'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    '@typescript-eslint/no-unused-vars': ['warn', { caughtErrorsIgnorePattern: '^_' }],
    'no-eval': 'error',
    'no-implied-eval': 'error',
    semi: ['warn', 'always'],
    quotes: ['warn', 'single', { avoidEscape: true }],
    indent: ['warn', 2],
    'max-len': ['warn', { code: 120 }],
    camelcase: 'warn',
    '@typescript-eslint/explicit-module-boundary-types': 'warn',
    '@typescript-eslint/no-explicit-any': 'error',
  },
  overrides: [
    {
      // Plain Node CommonJS tooling; tsconfig has no allowJs, so no type-aware parsing.
      files: ['**/*.cjs'],
      parserOptions: {
        project: null,
        sourceType: 'script',
      },
    },
    {
      files: ['scripts/**/*.{js,cjs,ts}', 'utils/**/*.{js,cjs,ts}'],
      rules: {
        'no-console': 'off',
      },
    },
    {
      files: ['test/**/*.{js,ts}'],
      rules: {
        // TypeChain factory names use trailing __factory by design.
        camelcase: 'off',
      },
    },
  ],
};
