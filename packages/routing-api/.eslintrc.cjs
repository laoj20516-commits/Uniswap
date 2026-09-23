/* eslint-env node */
const shared = require('../../config/eslint/sdk-package.eslintrc.cjs')

module.exports = {
  ...shared,
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  overrides: [
    ...(shared.overrides ?? []),
    {
      files: ['lib/**/*.ts', 'test/**/*.ts'],
      rules: {
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-require-imports': 'off',
      },
    },
    {
      // tsconfig.json excludes `test/`, so typed lint must not require those files to be in the project.
      files: ['test/**'],
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: { node: true, es2022: true, mocha: true, jest: true },
    },
  ],
}
