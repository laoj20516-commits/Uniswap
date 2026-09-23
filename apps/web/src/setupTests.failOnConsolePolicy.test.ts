import {
  failOnConsoleSeverityFlags,
  normaliseFailOnConsoleMessage,
  shouldAllowFailOnConsoleMessage,
  shouldSilenceFailOnConsoleMessage,
} from 'setupTests.failOnConsolePolicy'

describe('normaliseFailOnConsoleMessage', () => {
  it('should preserve string messages', () => {
    expect(normaliseFailOnConsoleMessage('hello')).toBe('hello')
  })

  it('should stringify non-string primitives', () => {
    expect(normaliseFailOnConsoleMessage(42)).toBe('42')
    expect(normaliseFailOnConsoleMessage(null)).toBe('null')
    expect(normaliseFailOnConsoleMessage(undefined)).toBe('undefined')
  })

  it('should stringify Error like objects via String()', () => {
    expect(normaliseFailOnConsoleMessage(new Error('boom'))).toMatch(/boom/)
  })
})

describe('shouldSilenceFailOnConsoleMessage', () => {
  it('should silence ConnectionProvider useConnect error (string)', () => {
    expect(
      shouldSilenceFailOnConsoleMessage(
        'useConnect must be used within a ConnectionProvider',
        'error',
      ),
    ).toBe(true)
  })

  it('should silence React 18 DEV HostRoot logCapturedError addendum for renderHook invariant in useConnect tests', () => {
    const msg = `The above error occurred in the <TestComponent> component:

    at hookProps (node_modules/@testing-library/react/dist/pure.js:307:5)
    at children (apps/web/src/hooks/useConnect.test.tsx:27:27)

Consider adding an error boundary to your tree to customize error handling behavior.
Visit https://reactjs.org/link/error-boundaries to learn more about error boundaries.`
    expect(shouldSilenceFailOnConsoleMessage(msg, 'error')).toBe(true)
  })

  it('should not silence the same React addendum when the stack is not from useConnect.test', () => {
    const msg = `The above error occurred in the <TestComponent> component:

    at hookProps (node_modules/@testing-library/react/dist/pure.js:307:5)
    at children (apps/web/src/hooks/otherHook.test.tsx:1:1)

Consider adding an error boundary to your tree to customize error handling behavior.
Visit https://reactjs.org/link/error-boundaries to learn more about error boundaries.`
    expect(shouldSilenceFailOnConsoleMessage(msg, 'error')).toBe(false)
  })

  it('should silence Uncaught useConnect + ConnectionProvider error shape', () => {
    expect(
      shouldSilenceFailOnConsoleMessage(
        'Uncaught Error: useConnect must be used within a ConnectionProvider',
        'error',
      ),
    ).toBe(true)
  })

  it('should not silence unrelated errors', () => {
    expect(shouldSilenceFailOnConsoleMessage('random failure', 'error')).toBe(false)
    expect(
      shouldSilenceFailOnConsoleMessage('Uncaught Error: something else', 'error'),
    ).toBe(false)
  })

  it('should silence Statsig multi-instance warnings on warn', () => {
    expect(shouldSilenceFailOnConsoleMessage('[Statsig] duplicate client', 'warn')).toBe(true)
  })

  it('should not silence Statsig text on non-warn channels', () => {
    expect(shouldSilenceFailOnConsoleMessage('[Statsig] duplicate client', 'error')).toBe(false)
    expect(shouldSilenceFailOnConsoleMessage('[Statsig] duplicate client', 'log')).toBe(false)
  })
})

describe('shouldAllowFailOnConsoleMessage', () => {
  it('should allow initOpenAPI log noise', () => {
    expect(shouldAllowFailOnConsoleMessage('[initOpenAPI] ready', 'log')).toBe(true)
  })

  it('should not allow unrelated logs', () => {
    expect(shouldAllowFailOnConsoleMessage('hello', 'log')).toBe(false)
  })

  it('should allow known moti transform error (string prefix)', () => {
    expect(
      shouldAllowFailOnConsoleMessage('[moti]: Invalid transform value. foo', 'error'),
    ).toBe(true)
  })

  it('should allow jestAnimatedProps DOM prop noise on error', () => {
    expect(
      shouldAllowFailOnConsoleMessage(
        'Warning: React does not recognize the `jestAnimatedProps` prop',
        'error',
      ),
    ).toBe(true)
  })

  it('should not allow unrelated errors', () => {
    expect(shouldAllowFailOnConsoleMessage('other error', 'error')).toBe(false)
  })
})

describe('failOnConsoleSeverityFlags', () => {
  it('should keep strict defaults for assert, debug, error, and warn', () => {
    expect(failOnConsoleSeverityFlags.shouldFailOnAssert).toBe(true)
    expect(failOnConsoleSeverityFlags.shouldFailOnDebug).toBe(true)
    expect(failOnConsoleSeverityFlags.shouldFailOnError).toBe(true)
    expect(failOnConsoleSeverityFlags.shouldFailOnWarn).toBe(true)
  })

  it('should align shouldFailOnInfo with jest-fail-on-console library default (false)', () => {
    expect(failOnConsoleSeverityFlags.shouldFailOnInfo).toBe(false)
  })

  it('should align shouldFailOnLog with jest-fail-on-console library default (false)', () => {
    expect(failOnConsoleSeverityFlags.shouldFailOnLog).toBe(false)
  })
})
