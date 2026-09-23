/** `jest.fn()` typed as `fetch` — avoids `as unknown as typeof fetch` in tests. */
export type JestFetchMock = jest.MockedFunction<typeof fetch>

export function createJestFetchMock(): JestFetchMock {
  return jest.fn() as JestFetchMock
}

let savedGlobalFetch: typeof globalThis.fetch | undefined

/** Replaces `globalThis.fetch` with a Jest mock; call {@link restoreGlobalFetchMock} in `afterEach`. */
export function installGlobalFetchMock(mock?: JestFetchMock): JestFetchMock {
  savedGlobalFetch = globalThis.fetch
  const fn = mock ?? createJestFetchMock()
  globalThis.fetch = fn
  return fn
}

export function restoreGlobalFetchMock(): void {
  if (savedGlobalFetch !== undefined) {
    globalThis.fetch = savedGlobalFetch
    savedGlobalFetch = undefined
  }
}
