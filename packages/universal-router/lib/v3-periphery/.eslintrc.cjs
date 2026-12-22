/* eslint-env node */
const shared = require('../../config/eslint/sdk-package.eslintrc.cjs')

module.exports = {
  ...shared,
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  ignorePatterns: [...(shared.ignorePatterns ?? []), 'typechain', 'artifacts', 'cache'],
  overrides: [
    ...(shared.overrides ?? []),
    {
      files: ['test/**/*.ts'],
      env: { mocha: true, node: true },
    },
  ],
}
