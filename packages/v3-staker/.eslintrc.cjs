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
      rules: {
        // Chai matcher / helper ambient modules use `module` / `namespace` declarations.
        '@typescript-eslint/no-namespace': 'off',
        '@typescript-eslint/prefer-namespace-keyword': 'off',
        '@typescript-eslint/no-unsafe-function-type': 'off',
        'no-prototype-builtins': 'off',
      },
    },
  ],
}
