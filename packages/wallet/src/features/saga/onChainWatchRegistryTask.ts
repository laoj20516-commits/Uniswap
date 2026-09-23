import type { Task } from 'redux-saga'

/**
 * Fork/spawn handle stored in the on-chain transaction watch registry
 * ({@link registerOnChainTransactionWatchTask} in `onChainTransactionWatchRegistry.ts`).
 *
 * Must remain a redux-saga `Task` so production code can `yield* cancel(task)` and tests can
 * assert `isRunning` / `isCancelled` on real forks — not a hand-rolled partial object.
 */
export type OnChainTransactionWatchTask = Task

/** Synchronous cancel for registry teardown (Jest `afterEach`); sagas should prefer `cancel(task)`. */
export function cancelOnChainTransactionWatchTaskIfRunning(
  task: OnChainTransactionWatchTask,
): void {
  if (task.isRunning()) {
    task.cancel()
  }
}
