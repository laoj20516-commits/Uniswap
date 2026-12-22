'use strict'

/**
 * Unified Jest `globals` + `process.env.TZ` from `globals.js` for every Jest entrypoint in the monorepo.
 *
 * - `withJestGlobals(config)` — spread/merge into `module.exports` (preserves package-specific `globals` overrides).
 * - `getJestGlobalsInner()` — only the inner key→value map (e.g. craco `configure` merging into `globals`).
 */

const shared = require('./globals')

/**
 * @param {Record<string, unknown>} [config]
 * @returns {Record<string, unknown>}
 */
function withJestGlobals(config = {}) {
  return {
    ...config,
    globals: {
      ...shared.globals,
      ...(config.globals || {}),
    },
  }
}

/**
 * @returns {Record<string, string | number | boolean>}
 */
function getJestGlobalsInner() {
  return { ...shared.globals }
}

module.exports = {
  withJestGlobals,
  getJestGlobalsInner,
}
