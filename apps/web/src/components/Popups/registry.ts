import { PopupContent } from 'components/Popups/types'
import { toast } from 'sonner'

type PopupListener = (content: PopupContent, key: string, removeAfterMs?: number) => string | number

type QueuedPopup = {
  content: PopupContent
  key: string
  removeAfterMs?: number
}

/**
 * Global toast registry. `PopupRenderer` (lazy AppChrome) registers the listener; sagas may
 * `addPopup` before that mounts — queue until a listener is attached so Confirmed toasts are
 * never silently dropped (production closed loop).
 */
class PopupRegistry {
  private listener: PopupListener | undefined
  private popupKeyToId = new Map<string, string | number>()
  private pending: QueuedPopup[] = []

  addPopup(content: PopupContent, key: string, removeAfterMs?: number): void {
    // Replace (do not no-op): finalize re-adds the same hash so Confirmed/"Swapped" toast can mount
    // after the pending toast — matching applyActivityUpdate batch refresh behavior.
    if (this.popupKeyToId.has(key)) {
      this.removePopup(key)
    }
    this.pending = this.pending.filter((item) => item.key !== key)

    if (!this.listener) {
      this.pending.push({ content, key, removeAfterMs })
      return
    }

    const toastId = this.listener(content, key, removeAfterMs)
    if (toastId !== undefined && toastId !== null) {
      this.popupKeyToId.set(key, toastId)
    }
  }

  addListener(listener: PopupListener): () => void {
    this.listener = listener
    const queued = this.pending
    this.pending = []
    for (const item of queued) {
      this.addPopup(item.content, item.key, item.removeAfterMs)
    }
    return () => {
      if (this.listener === listener) {
        this.listener = undefined
      }
    }
  }

  removePopup(key: string): void {
    this.pending = this.pending.filter((item) => item.key !== key)
    const toastId = this.popupKeyToId.get(key)
    this.popupKeyToId.delete(key)
    if (toastId !== undefined) {
      toast.dismiss(toastId)
    }
  }
}

export const popupRegistry = new PopupRegistry()
