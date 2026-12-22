/**
 * Mirrors `apps/web/src/setupTests.core.ts` `jest-fail-on-console` usage.
 *
 * Same distinction as web:
 * - `silenceMessage` — expected noise: do not fail and do **not** forward to the real console (see Statsig / useConnect there).
 * - `allowMessage` — tolerated but still logged via the original console method (web uses this for some Moti/React warnings).
 *
 * RN-only Tamagui tests in other packages (e.g. `packages/uniswap/jest-setup.js`) filter `console.warn` for RN core
 * deprecation spam; this package mixes jsdom + `react-dom` with `@tamagui/core/native-test`, so React DOM logs RN `View`
 * warnings on `console.error` — we silence those like web silences known-safe errors.
 *
 * Web additionally keeps jsdom quiet via `installJestNockCompatibleFetch` / `jestLocalhostApiNocks`; prefer that pattern
 * for unexpected HTTP noise rather than widening filters here.
 *
 * @see https://github.com/ValentinH/jest-fail-on-console
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const failOnConsole = require('jest-fail-on-console')

/** Strip ANSI so matchers work when callers prefix messages with color codes. */
function stripAnsi(s) {
  return s.replace(/\u001b\[[0-9;]*m/g, '')
}

failOnConsole({
  shouldFailOnAssert: true,
  shouldFailOnDebug: true,
  shouldFailOnError: true,
  shouldFailOnInfo: true,
  shouldFailOnLog: true,
  shouldFailOnWarn: true,
  silenceMessage: (message, methodName) => {
    const msg = stripAnsi(typeof message === 'string' ? message : String(message))
    // Match web: non-string `console.error` payloads still need stable matching.
    if (
      methodName === 'error' &&
      (/useConnect must be used within a ConnectionProvider/.test(msg) ||
        (/Uncaught/.test(msg) && msg.includes('useConnect') && msg.includes('ConnectionProvider')))
    ) {
      return true
    }
    // RN `View` jest mock + react-dom/jsdom (real Sheet/portal tests): suppress like web does for known-safe errors.
    if (
      methodName === 'error' &&
      msg.includes('Warning:') &&
      /jest[\\/]mockComponent\.js/.test(msg)
    ) {
      return true
    }
    return false
  },
  allowMessage: (message, methodName) => {
    const msg = stripAnsi(typeof message === 'string' ? message : String(message))

    if (methodName === 'error') {
      // Web parity: moti / animated props noise when deps log through React.
      if (msg.startsWith('[moti]: Invalid transform value.')) {
        return true
      }
      if (msg.includes('jestAnimatedProps')) {
        return true
      }
    }

    return false
  },
})
