/**
 * Node-only packages (subgraph mappings, CLI scripts, tooling).
 * Extends shared base rules + TypeScript; no browser env, no app-level restricted-imports
 * (consumers like subgraphs often disable `@typescript-eslint/no-restricted-imports` locally).
 */
module.exports = {
  extends: [require.resolve('./base.js')],
  env: {
    browser: false,
    node: true,
  },
  parserOptions: {
    ecmaFeatures: {
      jsx: false,
    },
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    'react/react-in-jsx-scope': 'off',
  },
}
