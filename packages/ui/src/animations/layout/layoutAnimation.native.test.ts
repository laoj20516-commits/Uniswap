import { LayoutAnimation } from 'react-native'
import { easeInEaseOutLayoutAnimation } from 'ui/src/animations/layout/layoutAnimation.native'

describe('layoutAnimation.native', () => {
  describe('easeInEaseOutLayoutAnimation', () => {
    it('should call LayoutAnimation.configureNext with the easeInEaseOut preset', () => {
      const spy = jest.spyOn(LayoutAnimation, 'configureNext')
      easeInEaseOutLayoutAnimation()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith(LayoutAnimation.Presets.easeInEaseOut)
      spy.mockRestore()
    })

    it('should not call configureNext when shouldSkip is true', () => {
      const spy = jest.spyOn(LayoutAnimation, 'configureNext')
      easeInEaseOutLayoutAnimation({ shouldSkip: true })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('should call configureNext with the linear preset when requested', () => {
      const spy = jest.spyOn(LayoutAnimation, 'configureNext')
      easeInEaseOutLayoutAnimation({ preset: 'linear' })
      expect(spy).toHaveBeenCalledWith(LayoutAnimation.Presets.linear)
      spy.mockRestore()
    })
  })

  describe('enableAndroidLayoutAnimationExperimental', () => {
    /** Minimal RN surface for this module — avoid `requireActual('react-native')` (jest-fail-on-console). */
    function mockReactNativeForLayoutAnimation(uiManager: {
      setLayoutAnimationEnabledExperimental?: ((flag: boolean) => void) | undefined
    }): void {
      jest.doMock('react-native', () => ({
        LayoutAnimation: {
          configureNext: jest.fn(),
          Presets: { easeInEaseOut: {}, linear: {}, spring: {} },
        },
        UIManager: uiManager,
      }))
    }

    function getAndroidPlatformMock(): { isAndroid: boolean; isIOS: boolean } {
      return {
        isAndroid: true,
        isIOS: false,
      }
    }

    function muteConsoleWarn(): ReturnType<typeof jest.spyOn> {
      return jest.spyOn(console, 'warn').mockImplementation(noop)
    }

    function noop(): void {}

    it('should invoke setLayoutAnimationEnabledExperimental(true) when Android and UIManager provides it', () => {
      jest.isolateModules(() => {
        const warnSpy = muteConsoleWarn()
        const mockSet = jest.fn()
        jest.doMock('utilities/src/platform', getAndroidPlatformMock)
        mockReactNativeForLayoutAnimation({ setLayoutAnimationEnabledExperimental: mockSet })
        require('ui/src/animations/layout/layoutAnimation.native')
        expect(mockSet).toHaveBeenCalledWith(true)
        mockSet.mockClear()
        const { enableAndroidLayoutAnimationExperimental: enable } =
          require('ui/src/animations/layout/layoutAnimation.native') as typeof import('ui/src/animations/layout/layoutAnimation.native')
        enable()
        expect(mockSet).toHaveBeenCalledTimes(1)
        expect(mockSet).toHaveBeenCalledWith(true)
        warnSpy.mockRestore()
      })
    })

    it('should not throw when setLayoutAnimationEnabledExperimental is missing', () => {
      jest.isolateModules(() => {
        const warnSpy = muteConsoleWarn()
        jest.doMock('utilities/src/platform', getAndroidPlatformMock)
        mockReactNativeForLayoutAnimation({ setLayoutAnimationEnabledExperimental: undefined })
        const { enableAndroidLayoutAnimationExperimental: enable } =
          require('ui/src/animations/layout/layoutAnimation.native') as typeof import('ui/src/animations/layout/layoutAnimation.native')
        expect(enable).not.toThrow()
        warnSpy.mockRestore()
      })
    })
  })
})
