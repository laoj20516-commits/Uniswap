/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  env: {
    es2022: true,
    node: true,
  },
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  ignorePatterns: [
    'node_modules/**',
    'cache/**',
    'artifacts/**',
    'coverage/**',
    'dist/**',
    // Bundled / minified vendor outputs — not source for ESLint to parse.
    'tools/vendor/**',
  ],
}
