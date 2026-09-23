// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { Keyboard } from 'react-native'
import {
  closeKeyboardBeforeCallback,
  dismissNativeKeyboard,
} from 'utilities/src/device/keyboard/dismissNativeKeyboard.native'

// Mock the react-native Keyboard module
jest.mock('react-native', () => ({
  Keyboard: {
    dismiss: jest.fn(),
    isVisible: jest.fn(),
  },
}))

describe('dismissNativeKeyboard', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('dismissNativeKeyboard', () => {
    it('should call Keyboard.dismiss', () => {
      dismissNativeKeyboard()
      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1)
    })
  })

  describe('closeKeyboardBeforeCallback', () => {
    it('should call callback immediately if keyboard is not visible', () => {
      const callback = jest.fn()
      const isVisible = Keyboard.isVisible as jest.Mock
      isVisible.mockReturnValue(false)

      const cancel = closeKeyboardBeforeCallback(callback)

      expect(callback).toHaveBeenCalledTimes(1)
      expect(Keyboard.dismiss).not.toHaveBeenCalled()
      cancel()
    })

    it('should dismiss then invoke callback when keyboard becomes hidden', () => {
      const callback = jest.fn()
      const isVisible = Keyboard.isVisible as jest.Mock
      isVisible.mockReturnValueOnce(true).mockReturnValue(false)

      closeKeyboardBeforeCallback(callback)

      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1)
      expect(callback).not.toHaveBeenCalled()

      jest.advanceTimersByTime(25)

      expect(callback).toHaveBeenCalledTimes(1)
    })

    it('should invoke callback after dismiss timeout if keyboard stays visible', () => {
      const callback = jest.fn()
      const isVisible = Keyboard.isVisible as jest.Mock
      isVisible.mockReturnValue(true)

      closeKeyboardBeforeCallback(callback)

      expect(callback).not.toHaveBeenCalled()
      jest.advanceTimersByTime(500)
      expect(callback).toHaveBeenCalledTimes(1)
      // Further ticks must not re-fire after settle.
      jest.advanceTimersByTime(100)
      expect(callback).toHaveBeenCalledTimes(1)
    })

    it('should cancel pending interval without invoking callback', () => {
      const callback = jest.fn()
      const isVisible = Keyboard.isVisible as jest.Mock
      isVisible.mockReturnValue(true)

      const cancel = closeKeyboardBeforeCallback(callback)
      cancel()

      jest.advanceTimersByTime(1000)
      expect(callback).not.toHaveBeenCalled()
    })
  })
})
