import { act } from '@testing-library/react-native'

/**
 * Poll hook state inside one async `act` (aligned with `apps/web/src/test-utils/apolloMockFlush.ts`).
 * Prefer over RTL `waitFor` when Apollo / deferred `setState` must stay inside the act environment.
 */
export async function waitForInAct(
  predicate: () => boolean,
  options?: { timeoutMs?: number; intervalMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? 5_000
  const intervalMs = options?.intervalMs ?? 0
  const deadline = Date.now() + timeoutMs
  await act(async () => {
    while (Date.now() < deadline) {
      if (predicate()) {
        return
      }
      await Promise.resolve()
      await new Promise<void>((resolve) => {
        setTimeout(resolve, intervalMs)
      })
    }
    throw new Error('waitForInAct: timeout waiting for hook state')
  })
}

/** Yield one macrotask inside `act` so SchemaLink / MockLink deferred updates can settle. */
export async function flushMockedApolloMacrotasks(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })
  })
}
