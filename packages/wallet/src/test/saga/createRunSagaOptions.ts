import type { RunSagaOptions } from 'redux-saga'

/**
 * Minimal `runSaga` options for wallet package tests (no Redux store).
 * Replaces `redux-saga` default `onError` console logging when capturing expected failures.
 */
export function createRunSagaOptions(
  captureTaskError?: (error: unknown) => void,
): RunSagaOptions<unknown, unknown> {
  return {
    dispatch: (): void => undefined,
    getState: (): Record<string, never> => ({}),
    onError(error: unknown): void {
      captureTaskError?.(error)
    },
  }
}
