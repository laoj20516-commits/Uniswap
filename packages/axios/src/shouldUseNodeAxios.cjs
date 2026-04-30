'use strict'

/**
 * Chooses vendored axios `dist/node/axios.cjs` vs `dist/browser/axios.cjs`.
 *
 * This file is **CommonJS only** and is not matched by Jest–Expo / RN `babel-jest` `[jt]sx?$`
 * transforms, so `process.env.JEST_WORKER_ID` is never rewritten by
 * `transform-inline-environment-variables` (which would freeze the wrong build at compile time).
 *
 * When this returns true, `index.ts` also pins `axios.defaults.adapter` to the Node `http` adapter:
 * the Node CJS bundle still lists `xhr` first, and jsdom defines `XMLHttpRequest`, which would
 * otherwise send traffic through XHR + CORS preflight instead of `http`/`https`.
 *
 * @returns {boolean}
 */
function shouldUseNodeAxiosCjs() {
  if (typeof process === 'undefined') {
    return false
  }
  const nodeVer = process.versions && process.versions.node
  if (nodeVer == null || nodeVer === '') {
    return false
  }
  // Jest + jsdom: `window` exists; without this branch we would load the XHR build (CORS preflight,
  // no `http`/`https` for nock). Prefer Node's HTTP stack whenever a Jest worker is active.
  const workerId = process.env.JEST_WORKER_ID
  if (typeof workerId === 'string' && workerId.length > 0) {
    return true
  }
  const g = globalThis
  if (typeof g.window !== 'undefined') {
    return false
  }
  if (g.navigator && g.navigator.product === 'ReactNative') {
    return false
  }
  return true
}

module.exports = shouldUseNodeAxiosCjs
