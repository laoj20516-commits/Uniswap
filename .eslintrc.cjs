module.exports = {
  root: true,
  // Packages without their own config (and repo-root scripts) must not fall through to espree-as-ES5.
  // Do not set `parserOptions.project` here: these files are outside every package tsconfig.
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  env: { node: true, es2022: true },
  ignorePatterns: [
    'node_modules',
    '.yarn',
    '.turbo',
    'coverage',
    'dist',
    'build',
    // Upstream axios test suite (jasmine/mocha globals); not part of our lint surface
    'packages/axios/vendor/**',
    // Legacy / tooling packages: no compatible flat ESLint project config at repo root
    'packages/v3-periphery/**',
    'packages/v3-sdk/**',
    'packages/permit2-sdk/**',
    'packages/router-sdk/**',
    'packages/routing-api/**',
    'packages/default-token-list/**',
    'packages/v2-core/**',
  ],
  // `config/**` uses `config/.eslintrc.cjs` (toolchain Node/CJS preset) when ESLint
  // resolves config from the linted file. Keep a thin parse override here so
  // lint-staged / root invocations never fall back to espree-as-ES5 on `.cjs`.
  overrides: [
    {
      files: ['**/*.{cjs,js}'],
      parser: 'espree',
      env: { node: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'script',
      },
    },
    {
      files: ['**/*.mjs'],
      parser: 'espree',
      env: { node: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
  ],
}
