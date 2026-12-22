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
      // Integration/Hardhat tests are outside tsconfig.eslint.json (src only).
      files: ['test/**'],
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      env: { node: true, es2022: true },
    },
  ],
}
