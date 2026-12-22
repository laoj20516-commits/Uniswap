import { act } from '@testing-library/react'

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
