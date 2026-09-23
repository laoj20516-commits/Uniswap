import { cancel } from 'typed-redux-saga'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  cancelOnChainTransactionWatchTaskIfRunning,
  type OnChainTransactionWatchTask,
} from 'wallet/src/features/saga/onChainWatchRegistryTask'

const onChainWatchTasks = new Map<string, OnChainTransactionWatchTask>()

export function getOnChainTransactionWatchKey(
  from: string,
  chainId: UniverseChainId,
  id: string,
): string {
  return `${from.toLowerCase()}:${chainId}:${id}`
}

/** Test-only: cancel active watchers and clear registry between cases (avoids open Jest handles). */
export function resetOnChainTransactionWatchRegistryForTests(): void {
  for (const task of onChainWatchTasks.values()) {
    cancelOnChainTransactionWatchTaskIfRunning(task)
  }
  onChainWatchTasks.clear()
}

/** Test-only: inspect active watcher task for integration assertions. */
export function getOnChainTransactionWatchTaskForTests(
  from: string,
  chainId: UniverseChainId,
  id: string,
): OnChainTransactionWatchTask | undefined {
  return onChainWatchTasks.get(getOnChainTransactionWatchKey(from, chainId, id))
}

/** Test-only: registry entry count (expect 1 when deduping per key). */
export function getOnChainTransactionWatchRegistrySizeForTests(): number {
  return onChainWatchTasks.size
}

export function clearOnChainTransactionWatchRegistryEntry(
  from: string,
  chainId: UniverseChainId,
  id: string,
): void {
  onChainWatchTasks.delete(getOnChainTransactionWatchKey(from, chainId, id))
}

export function registerOnChainTransactionWatchTask(
  from: string,
  chainId: UniverseChainId,
  id: string,
  task: OnChainTransactionWatchTask,
): void {
  onChainWatchTasks.set(getOnChainTransactionWatchKey(from, chainId, id), task)
}

export function* cancelOnChainTransactionWatch(
  from: string,
  chainId: UniverseChainId,
  id: string,
): Generator<unknown, void> {
  const key = getOnChainTransactionWatchKey(from, chainId, id)
  const existing = onChainWatchTasks.get(key)
  if (existing?.isRunning()) {
    yield* cancel(existing)
  }
  onChainWatchTasks.delete(key)
}
