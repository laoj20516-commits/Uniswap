const path = require('path')
let { interface: restrictedImports } = require('@uniswap/eslint-config/restrictedImports')

/** Absolute so a repo-root `eslint <file>` does not enumerate the whole monorepo. */
const webSrc = path.resolve(__dirname, '../../apps/web/src')

module.exports = {
  extends: [require.resolve('./base.js')],
  env: {
    browser: true,
    node: false,
  },
  plugins: ['react', 'react-hooks', 'no-relative-import-paths', 'local-rules'],
  ignorePatterns: ['**/__generated__/', '**/INPUT_URL/**'],
  parserOptions: {
    ecmaFeatures: {
      jsx: true,
    },
  },
  rules: {
    'react/react-in-jsx-scope': 'off',
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: ['functions/**'],
      rules: {
        'import/no-unused-modules': ['error', { unusedExports: true, src: [webSrc] }],
      },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: ['*.native.*', '*.ios.*', '*.android.*'],
      rules: {
        '@typescript-eslint/no-restricted-imports': ['error', restrictedImports],
      },
    },
  ],
}
