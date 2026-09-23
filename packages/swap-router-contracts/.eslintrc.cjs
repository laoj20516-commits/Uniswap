/* eslint-env node */
const shared = require('../../config/eslint/sdk-package.eslintrc.cjs')

module.exports = {
  ...shared,
  parserOptions: {
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
  },
  ignorePatterns: [...(shared.ignorePatterns ?? []), 'typechain', 'artifacts', 'cache'],
  overrides: [
    ...(shared.overrides ?? []),
    {
      // Package tsconfig types tests only; src is not in parserOptions.project.
      files: ['src/**/*.ts'],
      parserOptions: {
        project: null,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
  ],
}
