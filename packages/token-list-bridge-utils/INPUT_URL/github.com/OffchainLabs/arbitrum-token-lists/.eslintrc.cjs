/** Standalone ESLint config (no @uniswap/eslint-config so yarn install works without monorepo). */
module.exports = {
  root: true,
  env: { node: true, es6: true },
  ignorePatterns: ['dist', 'node_modules', 'src/Assets/*.json', '.eslintrc.js'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'eslint-config-prettier',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint', 'jest'],
  overrides: [
    { files: ['__test__/**/*.ts'], env: { jest: true }, extends: ['plugin:jest/recommended'] },
    {
      files: ['**/*.ts', '**/*.tsx'],
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
        ],
        '@typescript-eslint/no-require-imports': 'off',
      },
    },
  ],
  rules: {
    '@typescript-eslint/no-unused-vars': [
      'error',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
    ],
    '@typescript-eslint/no-require-imports': 'off',
  },
}
