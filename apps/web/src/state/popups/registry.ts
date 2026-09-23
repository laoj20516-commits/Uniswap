import type { PopupContent } from '~/state/popups/types'

/**
 * No-op popup registry shim for local monorepo (upstream toast registry not present).
 */
export const popupRegistry = {
  addPopup(_content: PopupContent, _key?: string, _removeAfterMs?: number): void {
    // intentionally empty
  },
  removePopup(_key: string): void {
    // intentionally empty
  },
}
