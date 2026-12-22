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
    // Local Nile scrape/working cache (gitignored); not package source
    'packages/sync-node-nile-orchestrator/cache/**',
    // SyncNode WalletConnect browser bundle (generated)
    'packages/syncnode-v2.4/web/v25/vendor/**',
    // Device Trust Lab console vendored Vue ESM (third-party; not first-party lint surface)
    'packages/syncnode-device-trust-verification-lab/web/console/vendor/**',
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
    {
      // Vendored SyncNode V2.5 merge package declares "type":"module" with .js imports.
      files: ['packages/sync-node-tron/vendor/**/*.js'],
      parser: 'espree',
      env: { node: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    {
      // SyncNode PWA ESM (incl. web/pwa/web-crypto/*); must follow the script default for **/*.js.
      files: ['packages/syncnode-v2.4/web/pwa/**/*.js'],
      excludedFiles: ['packages/syncnode-v2.4/web/pwa/service-worker.js'],
      parser: 'espree',
      env: { browser: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    {
      // SMV Lab Vue dashboard ("type":"module") — vite.config.js + src/*.js
      files: ['packages/syncnode-security-mechanism-lab-v3/dashboard/**/*.{js,mjs}'],
      parser: 'espree',
      env: { node: true, browser: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    {
      // SyncNode Mode A Vite PWA ("type":"module") — vite.config.js + src/*.js
      files: ['packages/syncnode-v2.4/web/pwa-vite/**/*.{js,mjs}'],
      excludedFiles: [
        'packages/syncnode-v2.4/web/pwa-vite/public/**',
        'packages/syncnode-v2.4/web/pwa-vite/node_modules/**',
        'packages/syncnode-v2.4/web/pwa-vite/dev-dist/**',
      ],
      parser: 'espree',
      env: { node: true, browser: true, serviceworker: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    {
      // TronLink.org lab mock/unified ESM (browser modules with .js imports).
      files: [
        'packages/sync-node-tron/upstream/tronlink/tronlink-org-lab/mock-shared/**/*.js',
        'packages/sync-node-tron/upstream/tronlink/tronlink-org-lab/unified-lab/**/*.js',
      ],
      parser: 'espree',
      env: { browser: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
  ],
}
