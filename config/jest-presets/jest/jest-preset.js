// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */
/**
 * Default monorepo Jest preset: `jest-preset-shared.js` + `testEnvironment: 'jsdom'`.
 *
 * Jest-Expo / native app configs must **not** import this file — use `jest-preset-shared` so `jest-expo` can
 * own `testEnvironment` (see shared file header).
 */
const shared = require('./jest-preset-shared.js')

/** @type any */
module.exports = {
  ...shared,
  testEnvironment: 'jsdom',
}
