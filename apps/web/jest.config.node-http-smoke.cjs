/* eslint-env node */
/**
 * Node-only HTTP smoke tests (e.g. `*.smoke.test.js`): real `http`/`https` to `127.0.0.1`, no jsdom, no `setupTests.core`.
 *
 * **Why a separate config:** Default web Jest loads `src/setupTests.ts` → `setupTests.core.ts`, which calls
 * `nock.disableNetConnect()` every `beforeEach`. That blocks real outbound TCP to a local ephemeral port,
 * so Express + supertest + `http-proxy-middleware` cannot reach a temporary backend — even if the test
 * calls `nock.enableNetConnect(...)`, hook order / `jest.resetModules()` / nock singletons can still flake.
 *
 * Run: `npx jest --config jest.config.node-http-smoke.cjs` or `yarn smoke:statsig-proxy`.
 * Includes `setupProxy.statsigProxy.smoke.test.js` and `setupProxy.webVitals.smoke.test.js`.
 * @see `package.json` `test` (chained after `craco test`).
 */
const path = require('path')
const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  displayName: 'web-node-http-smoke',
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.smoke.test.js'],
  modulePaths: [path.join(__dirname, 'src')],
  moduleFileExtensions: ['js', 'json'],
  // Plain CommonJS; no React / SWC needed for these files.
  transform: {},
  testTimeout: 60_000,
})
