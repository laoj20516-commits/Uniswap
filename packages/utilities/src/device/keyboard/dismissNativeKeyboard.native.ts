// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { Keyboard } from 'react-native'

const KEYBOARD_DISMISS_POLLING_INTERVAL = 25
const KEYBOARD_DISMISS_TIMEOUT = 500

export function dismissNativeKeyboard(): void {
  Keyboard.dismiss()
}

/**
 * Dismisses the keyboard (when visible), then runs `callback` once it is gone or after timeout.
 * Returns a cancel function that clears the polling interval without invoking `callback`
 * (call on unmount / superseded navigation so timers do not outlive the host).
 */
export function closeKeyboardBeforeCallback(callback: () => void): () => void {
  if (!Keyboard.isVisible()) {
    callback()
    return (): void => {}
  }

  dismissNativeKeyboard()
  const dismissRequestTime = Date.now()
  let settled = false

  const intervalId = setInterval(() => {
    const timePassed = Date.now() - dismissRequestTime
    if (!Keyboard.isVisible() || timePassed >= KEYBOARD_DISMISS_TIMEOUT) {
      if (settled) {
        return
      }
      settled = true
      clearInterval(intervalId)
      callback()
    }
  }, KEYBOARD_DISMISS_POLLING_INTERVAL)

  return (): void => {
    if (settled) {
      return
    }
    settled = true
    clearInterval(intervalId)
  }
}
