/**
 * Pure policy for `jest-fail-on-console` (see `setupTests.core.ts`).
 * Kept in a separate module so Jest can unit-test rules without loading the global harness.
 */

export function normaliseFailOnConsoleMessage(message: unknown): string {
  return typeof message === 'string' ? message : String(message)
}

/** Runs before `allowMessage`; fully suppresses capture (no fail, no passthrough). */
export function shouldSilenceFailOnConsoleMessage(message: unknown, methodName: string): boolean {
  const msg = normaliseFailOnConsoleMessage(message)
  /**
   * `useConnect` throws when {@link ConnectionContext} is missing (same invariant as wagmi hooks).
   * - First DEV `console.error` may carry `Error: useConnect must be used…` (matched below).
   * - React 18 `react-dom` `logCapturedError` then emits a **second** `console.error` whose body is
   *   only component stack + "Consider adding an error boundary…" — it **omits** the thrown message
   *   on purpose (`react-dom.development.js` ~18699–18704). Jest still records that call; without a
   *   narrow rule, `jest-fail-on-console` fails while the test correctly expects `toThrow`.
   * We only match RTL `renderHook`’s inner `<TestComponent>` **and** a frame in `useConnect.test.*`
   * so arbitrary hook failures elsewhere stay loud.
   */
  if (
    methodName === 'error' &&
    msg.includes('The above error occurred in the <TestComponent>') &&
    msg.includes('Consider adding an error boundary to your tree to customize error handling behavior') &&
    /useConnect\.test\.(tsx|jsx)\b/.test(msg)
  ) {
    return true
  }
  if (
    methodName === 'error' &&
    (/useConnect must be used within a ConnectionProvider/.test(msg) ||
      (/Uncaught/.test(msg) && msg.includes('useConnect') && msg.includes('ConnectionProvider')))
  ) {
    return true
  }
  if (methodName === 'warn' && typeof message === 'string' && message.includes('[Statsig]')) {
    return true
  }
  return false
}

/** Allows the message through to the real console and skips failure (still not “silenced”). */
export function shouldAllowFailOnConsoleMessage(message: unknown, methodName: string): boolean {
  const msg = normaliseFailOnConsoleMessage(message)
  if (methodName === 'log' && msg.includes('[initOpenAPI]')) {
    return true
  }
  if (methodName === 'error') {
    if (msg.startsWith('[moti]: Invalid transform value.')) {
      return true
    }
    if (msg.includes('jestAnimatedProps')) {
      return true
    }
  }
  return false
}

/**
 * Severity switches aligned with `jest-fail-on-console` defaults where practical:
 * - `shouldFailOnInfo: false` — library default; `info` is high-churn from deps and not a CI signal here.
 * - `shouldFailOnLog: false` — library default; logs are noisy in Jest; noisy `log` stays out of fail-on-console.
 *   Known `log` noise (e.g. `[initOpenAPI]`) is still filtered via `console.log` spy in `setupTests.core.ts`.
 */
export const failOnConsoleSeverityFlags = {
  shouldFailOnAssert: true,
  shouldFailOnDebug: true,
  shouldFailOnError: true,
  shouldFailOnInfo: false,
  shouldFailOnLog: false,
  shouldFailOnWarn: true,
} as const
