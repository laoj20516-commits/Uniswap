/* eslint-env node */
/**
 * Leak detection for the main web suite.
 *
 * Why not `craco test --config=…`?
 * `react-scripts/scripts/test.js` always appends a second `--config` with
 * `JSON.stringify(createJestConfig(...))` (see node_modules/react-scripts/scripts/test.js ~64–72).
 * A user-supplied `--config` then yields **two** `--config` flags; Jest/yargs ends up with
 * `argv.config` that is not a string (often an array). `jest-cli/build/args.js` `check()` then does
 * `argv.config.match(/\.(js|ts|…)…/)` (~80–83) → **TypeError: argv.config.match is not a function**.
 *
 * Fix: run `jest --config=jest.open-handles.config.cjs` directly (this file still `require()`s the
 * craco-built `jest.config.cjs`). `forceExit` stays off here — use `yarn test` for that.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test'

const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
