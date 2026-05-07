module.exports = {
  root: true,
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
  // lint-staged runs eslint on these paths; default espree treats .cjs as ES5 → `const` parse error
  overrides: [
    {
      files: ['config/clash-verge-rev/**/*.cjs'],
      env: { node: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'script',
      },
    },
  ],
}
