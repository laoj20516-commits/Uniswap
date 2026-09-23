import { MISMATCH_TOAST_POPUP_KEY } from 'components/Popups/constants'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { toast } from 'sonner'

jest.mock('sonner', () => ({
  toast: {
    dismiss: jest.fn(),
  },
}))

describe('popupRegistry', () => {
  let unsubscribe: (() => void) | undefined

  beforeEach(() => {
    unsubscribe?.()
    unsubscribe = undefined
    jest.mocked(toast.dismiss).mockClear()
  })

  afterEach(() => {
    unsubscribe?.()
    unsubscribe = undefined
  })

  it('dismisses the toast before clearing the key mapping', () => {
    const listener = jest.fn().mockReturnValue('toast-123')
    unsubscribe = popupRegistry.addListener(listener)
    popupRegistry.addPopup({ type: PopupType.Transaction, hash: '0xbatch' }, '0xbatch')

    popupRegistry.removePopup('0xbatch')

    expect(toast.dismiss).toHaveBeenCalledWith('toast-123')
    popupRegistry.removePopup('0xbatch')
    expect(toast.dismiss).toHaveBeenCalledTimes(1)
  })

  it('replaces an existing popup with the same key so Confirmed toast can remount', () => {
    const listener = jest.fn().mockReturnValueOnce('toast-pending').mockReturnValueOnce('toast-confirmed')
    unsubscribe = popupRegistry.addListener(listener)
    popupRegistry.addPopup({ type: PopupType.Transaction, hash: '0xabc' }, '0xabc')
    popupRegistry.addPopup({ type: PopupType.Transaction, hash: '0xabc' }, '0xabc', 10_000)

    expect(toast.dismiss).toHaveBeenCalledWith('toast-pending')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('should replace mismatch toasts that reuse the stable popup key instead of stacking', () => {
    const listener = jest.fn().mockReturnValueOnce('mismatch-1').mockReturnValueOnce('mismatch-2')
    unsubscribe = popupRegistry.addListener(listener)
    popupRegistry.addPopup({ type: PopupType.Mismatch }, MISMATCH_TOAST_POPUP_KEY, Infinity)
    popupRegistry.addPopup({ type: PopupType.Mismatch }, MISMATCH_TOAST_POPUP_KEY, Infinity)

    expect(toast.dismiss).toHaveBeenCalledWith('mismatch-1')
    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener).toHaveBeenLastCalledWith({ type: PopupType.Mismatch }, MISMATCH_TOAST_POPUP_KEY, Infinity)
  })

  it('should pass the popup key into the listener so PopupRenderer can set Sonner id', () => {
    const listener = jest.fn().mockReturnValue(MISMATCH_TOAST_POPUP_KEY)
    unsubscribe = popupRegistry.addListener(listener)
    popupRegistry.addPopup({ type: PopupType.Mismatch }, MISMATCH_TOAST_POPUP_KEY, Infinity)

    expect(listener).toHaveBeenCalledWith(
      { type: PopupType.Mismatch },
      MISMATCH_TOAST_POPUP_KEY,
      Infinity,
    )
  })

  it('queues popups until a listener attaches so lazy AppChrome cannot drop Confirmed toasts', () => {
    popupRegistry.addPopup({ type: PopupType.Transaction, hash: '0xlate' }, '0xlate', 10_000)

    const listener = jest.fn().mockReturnValue('toast-queued')
    unsubscribe = popupRegistry.addListener(listener)

    expect(listener).toHaveBeenCalledWith(
      { type: PopupType.Transaction, hash: '0xlate' },
      '0xlate',
      10_000,
    )
  })
})
