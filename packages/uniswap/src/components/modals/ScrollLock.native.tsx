/**
 * React Native has no `document` / viewport scrollbar model; scroll containment is handled by
 * Modal, bottom sheets, and list primitives. These exports mirror the web API as **no-ops** so
 * shared call sites (e.g. `useUpdateScrollLock`) never throw on native.
 */

export function initializeScrollWatcher(): void {}

export function updateScrollLock(_props: { isModalOpen: boolean }): void {}

export function useUpdateScrollLock(_props: { isModalOpen: boolean }): void {}

/** Test-only hook on web; no-op on native for export parity. */
export function resetScrollLockForTests(): void {}
