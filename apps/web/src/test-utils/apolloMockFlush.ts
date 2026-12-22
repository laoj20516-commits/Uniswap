import { act } from '@testing-library/react'

/**
 * Poll hook state inside one async `act` (aligned with `packages/uniswap/src/test/apolloMockFlush.ts`).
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

/**
 * Apollo `MockLink` resolves mocked operations via `setTimeout(0)`, so `useQuery` updates may land after
 * `render` / `renderHook` return. Run inside `act` once per test teardown to avoid React act warnings.
 */
export async function flushMockedApolloMacrotasks(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })
  })
}
