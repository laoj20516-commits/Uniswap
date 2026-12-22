/**
 * Jest / RTL bootstrap Statsig stack (lives next to {@link ./statsig.ts} and {@link ./statsig.native.ts}).
 *
 * Production resolves `sdk/statsig` to web or RN re-exports. `@statsig/react-native-bindings` clears the
 * re-exported `StatsigClient` (apps use `StatsigClientRN`); evaluation hooks still use `StatsigContext`
 * from `@statsig/react-bindings`. Unit tests therefore construct the web `StatsigClient` here and wrap
 * with `StatsigProvider` so `useGateValue` / {@link ../hooks.ts} see a real client — same pattern as
 * {@link ../test/primeStatsigGatesForUnitTest.ts} via {@link getBootstrapStatsigClientConstructor}.
 */
export { StatsigClient, StatsigProvider, type StatsigUser } from '@statsig/react-bindings'

/**
 * Prefer RN `StatsigClient` when the package exposes a constructor; otherwise use web `StatsigClient`
 * (Expo / mobile Jest typically hits the web path because RN barrel sets `StatsigClient` to `undefined`).
 */
export function getBootstrapStatsigClientConstructor(): typeof import('@statsig/react-bindings').StatsigClient {
  try {
    const rn =
      require('@statsig/react-native-bindings') as typeof import('@statsig/react-native-bindings')
    if (typeof rn.StatsigClient === 'function') {
      return rn.StatsigClient as typeof import('@statsig/react-bindings').StatsigClient
    }
  } catch {
    /* not installed */
  }
  const web = require('@statsig/react-bindings') as typeof import('@statsig/react-bindings')
  return web.StatsigClient
}
