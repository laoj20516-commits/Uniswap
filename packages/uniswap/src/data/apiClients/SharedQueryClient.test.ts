import { useQuery } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react-native'
import {
  LONG_QUERY_GC_TIME_MS_FOR_TESTS,
  SharedQueryClient,
} from 'uniswap/src/data/apiClients/SharedQueryClient'
import { renderHookWithProviders } from 'uniswap/src/test/render'

const LONG_GC_QUERY_KEY = ['SharedQueryClient', 'contract', 'longGc'] as const
const DEFAULT_GC_QUERY_KEY = ['SharedQueryClient', 'contract', 'defaultGc'] as const
const LONG_GC_TIMER_QUERY_KEY = ['SharedQueryClient', 'contract', 'longGcTimer'] as const

type LongGcTimerPayload = { token: string }

async function flushUntil(predicate: () => boolean, maxTicks = 30): Promise<void> {
  for (let i = 0; i < maxTicks; i++) {
    if (predicate()) {
      return
    }

    await act(async () => {
      await Promise.resolve()
    })
  }
  expect(predicate()).toBe(true)
}

describe('SharedQueryClient (test env gcTime)', () => {
  beforeEach(() => {
    SharedQueryClient.removeQueries({ queryKey: LONG_GC_QUERY_KEY })
    SharedQueryClient.removeQueries({ queryKey: DEFAULT_GC_QUERY_KEY })
    SharedQueryClient.removeQueries({ queryKey: LONG_GC_TIMER_QUERY_KEY })
  })

  it('retains cached data after unmount when useQuery sets gcTime to LONG_QUERY_GC_TIME_MS_FOR_TESTS', async () => {
    const queryFn = jest.fn().mockResolvedValue({ token: 'long-gc' })

    const { unmount } = renderHookWithProviders(() =>
      useQuery({
        queryKey: LONG_GC_QUERY_KEY,
        queryFn,
        staleTime: Infinity,
        gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS,
      }),
    )

    await waitFor(() => {
      expect(SharedQueryClient.getQueryData(LONG_GC_QUERY_KEY)).toEqual({ token: 'long-gc' })
    })

    unmount()

    expect(SharedQueryClient.getQueryData(LONG_GC_QUERY_KEY)).toEqual({ token: 'long-gc' })
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('drops cached data after unmount when gcTime is omitted (SharedQueryClient test default)', async () => {
    const queryFn = jest.fn().mockResolvedValue({ token: 'default-gc' })

    const { unmount } = renderHookWithProviders(() =>
      useQuery({
        queryKey: DEFAULT_GC_QUERY_KEY,
        queryFn,
        staleTime: Infinity,
      }),
    )

    await waitFor(() => {
      expect(SharedQueryClient.getQueryData(DEFAULT_GC_QUERY_KEY)).toEqual({ token: 'default-gc' })
    })

    unmount()

    // Test env default `gcTime` is `0` — cache drops on unmount via notifyManager (no long GC timer).
    await waitFor(() => {
      expect(SharedQueryClient.getQueryData(DEFAULT_GC_QUERY_KEY)).toBeUndefined()
    })
  })

  it('clears long-gc cache entry only after jest.advanceTimersByTime(gcTime) when using fake timers', async () => {
    jest.useFakeTimers()

    try {
      const queryFn = jest.fn().mockResolvedValue({ token: 'timer-long-gc' })

      const { unmount } = renderHookWithProviders(() =>
        useQuery({
          queryKey: LONG_GC_TIMER_QUERY_KEY,
          queryFn,
          staleTime: Infinity,
          gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS,
        }),
      )

      await flushUntil(
        () =>
          SharedQueryClient.getQueryData<LongGcTimerPayload>(LONG_GC_TIMER_QUERY_KEY)?.token ===
          'timer-long-gc',
      )

      unmount()

      expect(SharedQueryClient.getQueryData<LongGcTimerPayload>(LONG_GC_TIMER_QUERY_KEY)).toEqual({
        token: 'timer-long-gc',
      })

      await act(() => {
        jest.advanceTimersByTime(LONG_QUERY_GC_TIME_MS_FOR_TESTS)
      })

      expect(
        SharedQueryClient.getQueryData<LongGcTimerPayload>(LONG_GC_TIMER_QUERY_KEY),
      ).toBeUndefined()
      expect(queryFn).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })
})
