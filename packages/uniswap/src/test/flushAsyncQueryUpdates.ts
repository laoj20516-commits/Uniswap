import { act } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

const MAX_FETCH_SPIN = 80

async function drainMicrotasks(rounds: number): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve()
  }
}

/**
 * Lets TanStack Query + hook microtasks settle inside `act`, following the same strategy as
 * `apps/web/src/test-utils/flushProviderAsyncState.ts`:
 * multi-round `Promise.resolve`, `setTimeout(0)` / `setImmediate`, then a short real-timer tail so
 * `notifyManager` and chained updates finish **before** assertions (avoids overlapping `act()` with
 * `waitFor` and long per-test timeouts).
 *
 * Then drains in-flight `SharedQueryClient` fetches until idle (bounded spin).
 *
 * Do **not** use under `jest.useFakeTimers()` unless timers are advanced — this relies on real
 * `setTimeout` (same constraint as the web helper).
 */
export async function flushAsyncQueryUpdates(): Promise<void> {
  await act(async () => {
    await drainMicrotasks(12)
    await new Promise<void>((r) => setTimeout(r, 0))
    if (typeof setImmediate === 'function') {
      await new Promise<void>((r) => setImmediate(r))
    }
    await drainMicrotasks(12)
    await new Promise<void>((r) => setTimeout(r, 0))
    await drainMicrotasks(8)
    await new Promise<void>((r) => setTimeout(r, 50))
  })

  let spins = 0
  while (SharedQueryClient.isFetching() && spins < MAX_FETCH_SPIN) {
    spins += 1
    await act(async () => {
      await drainMicrotasks(4)
      await new Promise<void>((resolve) => setImmediate(resolve))
    })
  }

  await act(async () => {
    await drainMicrotasks(8)
    await new Promise<void>((r) => setTimeout(r, 0))
    if (typeof setImmediate === 'function') {
      await new Promise<void>((r) => setImmediate(r))
    }
    await drainMicrotasks(4)
  })
}
