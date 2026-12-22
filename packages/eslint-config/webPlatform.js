const { webPlatform: restrictedImports } = require('@uniswap/eslint-config/restrictedImports')

/**
 * Override globs use path.relative(matchBasePath, filePath); matchBasePath is this file's directory
 * (`packages/eslint-config`), not the linted package cwd. Wallet files look like `../wallet/src/...`.
 * ESLint also rejects `excludedFiles` patterns that contain `..` (@eslint/eslintrc OverrideTester), so we cannot
 * exclude that tree from here. `packages/wallet` re-applies `restrictedImports.native` in its own `.eslintrc.cjs`.
 */
module.exports = {
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: ['*.native.*', '*.ios.*', '*.android.*'],
      rules: {
        '@typescript-eslint/no-restricted-imports': ['error', restrictedImports],
      },
    },
  ],
}
