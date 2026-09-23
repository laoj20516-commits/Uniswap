import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

declare global {
  // eslint-disable-next-line no-var -- React reads this global flag; `var` merges across modules.
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
  interface Window {
    IS_REACT_ACT_ENVIRONMENT?: boolean
  }
}

/**
 * React 18+ concurrent roots require `globalThis.IS_REACT_ACT_ENVIRONMENT === true` before
 * `act()` from `react` / test renderers is considered valid. React Native's Jest preset sets this,
 * but some entrypoints (TanStack `notifyManager`, early `setupFiles` rAF patches) can run before
 * that preset runs or after a reset — re-asserting here keeps `act` consistent with
 * `@testing-library/react-native` (same RN test renderer contract as production components).
 *
 * Call from package Jest `setupFiles` / `setupFilesAfterEnv` **before** any `act(...)` that is not
 * already inside a test body. No-op outside unit test runtimes (see {@link isUnitTestRuntime}).
 */
export function ensureReactActEnvironmentForUnitTests(): void {
  if (!isUnitTestRuntime()) {
    return
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  if (typeof global !== 'undefined') {
    global.IS_REACT_ACT_ENVIRONMENT = true
  }
  if (typeof window !== 'undefined') {
    window.IS_REACT_ACT_ENVIRONMENT = true
  }
}
