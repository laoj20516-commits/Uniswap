/* eslint-env node */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  env: { es6: true },
  ignorePatterns: ['node_modules', 'build', 'coverage', 'types'],
  plugins: ['import', 'eslint-comments'],
  extends: [
    'eslint:recommended',
    'plugin:eslint-comments/recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:import/typescript',
    'prettier',
  ],
  globals: { BigInt: true, console: true, WebAssembly: true },
  rules: {
    'eslint-comments/no-unlimited-disable': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
    'eslint-comments/disable-enable-pair': ['error', { allowWholeFile: true }],
    'eslint-comments/no-unused-disable': 'error',
    'import/order': ['error', { 'newlines-between': 'always', alphabetize: { order: 'asc' } }],
    'sort-imports': ['error', { ignoreDeclarationSort: true, ignoreCase: true }],
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'ethers',
            message: "Please import from '@ethersproject/module' directly to support tree-shaking.",
          },
          {
            name: 'mnemonist',
            message: "Please import from 'mnemonist/module' directly to support tree-shaking.",
          },
        ],
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.{cjs,mjs,js}', 'scripts/**', 'hardhat.config.*'],
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: { node: true, es2022: true },
      rules: {
        '@typescript-eslint/no-require-imports': 'off',
        '@typescript-eslint/no-var-requires': 'off',
      },
    },
    {
      files: ['test/**/*.ts'],
      env: { jest: true },
      rules: {
        '@typescript-eslint/ban-ts-comment': 'off',
        '@typescript-eslint/no-loss-of-precision': 'off',
        '@typescript-eslint/no-var-requires': 'off',
        'no-restricted-imports': 'off',
      },
    },
  ],
}
