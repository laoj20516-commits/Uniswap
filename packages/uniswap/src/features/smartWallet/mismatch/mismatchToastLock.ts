/**
 * Sync lock for concurrent `onHasAnyMismatch` before Redux `hasShownMismatchToast` commits.
 * Module-level so StrictMode / reconnect cannot stack Infinity mismatch toasts.
 */
let mismatchToastShowScheduled = false

export function isMismatchToastShowScheduled(): boolean {
  return mismatchToastShowScheduled
}

export function markMismatchToastShowScheduled(): void {
  mismatchToastShowScheduled = true
}

export function resetMismatchToastShowLock(): void {
  mismatchToastShowScheduled = false
}
