/**
 * JS tooling (Jest, scripts) is not in package tsconfig programs.
 * Spread this into the package `.eslintrc` `overrides` array — parserOptions from an
 * extended config do not override a package-level `parserOptions.project`.
 */
module.exports = [
  {
    files: ['**/*.cjs', '**/*.mjs', '**/jest*.js', '**/scripts/**/*.js', '**/hardhat.config.js'],
    parser: '@typescript-eslint/parser',
    parserOptions: {
      project: null,
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    env: { node: true, es2022: true },
    rules: {
      'local-rules/i18n': 'off',
      'local-rules/prevent-this-method-destructure': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
]
