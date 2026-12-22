import { performance as nodePerformance } from 'perf_hooks'

export type FakeTimersWithStubbedPerformanceMarkHandle = {
  /** Restores `performance.mark` and real Jest timers. */
  restore: () => void
}

/**
 * For code paths that call `calculateElapsedTimeWithPerformanceMarkMs` (web):
 * - `jest.useFakeTimers()` replaces `global.performance` and breaks `performance.mark`.
 * - Real `performance.mark` returns timeline `startTime`, not `Date.now() - fallbackStartTime`.
 *
 * This helper uses fake `Date`/`setTimeout` clocks, restores Node's `performance`, and stubs
 * `mark` to return a falsy value so the web helper falls back to `Date.now() - fallbackStartTime`.
 *
 * `globalThis.performance` is W3C `Performance` (lib.dom); Node `perf_hooks` is structurally different,
 * so `globalThis.performance = nodePerformance` is a TS error. `Reflect.set` applies the runtime write.
 */
export function setupFakeTimersWithStubbedPerformanceMark(
  now = 1_700_000_000_000,
): FakeTimersWithStubbedPerformanceMarkHandle {
  jest.useFakeTimers({ now })
  Reflect.set(globalThis, 'performance', nodePerformance)
  const markSpy = jest.spyOn(nodePerformance, 'mark')
  // @ts-expect-error Test double: `undefined` is falsy so `calculateElapsedTimeWithPerformanceMarkMs.web` uses `Date.now() - fallbackStartTime`.
  markSpy.mockImplementation(() => undefined)

  return {
    restore: (): void => {
      markSpy.mockRestore()
      jest.useRealTimers()
    },
  }
}
