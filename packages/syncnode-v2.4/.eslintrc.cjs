module.exports = {
  ignorePatterns: [
    'web/pwa/jsQR.js',
    // Built by `npm run walletconnect:bundle` — not package source for ESLint.
    'web/v25/vendor/**',
    'web/pwa-dist/**',
    'web/pwa-vite/public/**',
    'web/pwa-vite/dev-dist/**',
  ],
  overrides: [
    {
      // Include subdirs (e.g. web/pwa/web-crypto/*.js); flat `*.js` missed nested ESM.
      files: ['web/pwa/**/*.js'],
      excludedFiles: ['web/pwa/service-worker.js'],
      parser: 'espree',
      env: { browser: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    {
      // Mode A Vite PWA ESM — must override root **/*.{cjs,js} script default.
      files: ['web/pwa-vite/**/*.{js,mjs}'],
      excludedFiles: ['web/pwa-vite/public/**', 'web/pwa-vite/node_modules/**'],
      parser: 'espree',
      env: { node: true, browser: true, serviceworker: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
  ],
}
