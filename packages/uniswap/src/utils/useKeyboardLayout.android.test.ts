import { renderHook } from '@testing-library/react-hooks'
import { act } from 'react-test-renderer'
import { useKeyboardLayout } from 'uniswap/src/utils/useKeyboardLayout'

const WINDOW_HEIGHT = 844
const KEYBOARD_HEIGHT = 300
const HIDDEN_KEYBOARD_Y = WINDOW_HEIGHT
const SHOWN_KEYBOARD_Y = WINDOW_HEIGHT - KEYBOARD_HEIGHT

const KEYBOARD_HANDLERS_KEY = '__useKeyboardLayoutAndroidTestHandlers'

type AndroidHandlers = {
  didShow: Array<(e: { endCoordinates: { screenY: number } }) => void>
  didHide: Array<(e: { endCoordinates: { screenY: number } }) => void>
}

// Jest resolves `utilities/src/platform` to index.ts (isAndroid: false). Pin Android for this suite.
jest.mock('utilities/src/platform', () => ({
  isAndroid: true,
  isIOS: false,
  isWeb: false,
  isMobileWeb: false,
  isWebIOS: false,
  isWebAndroid: false,
  isTouchable: true,
  isHoverable: false,
  isChrome: false,
  isSafari: false,
  isMobileWebSafari: false,
  isMobileWebAndroid: false,
  isExtension: false,
  isMobileApp: true,
  isInterface: false,
  isInterfaceDesktop: false,
}))

// Native hook uses Keyboard.addListener('keyboardDidShow' | 'keyboardDidHide', …) on Android.
// Do not `...requireActual('react-native')` here: `.android.test.ts` pulls the Android RN graph
// (e.g. StatusBar → NativeStatusBarManagerAndroid) which throws in Jest without native bindings.
jest.mock('react-native', () => {
  const windowDims = { width: 390, height: WINDOW_HEIGHT, scale: 2, fontScale: 1 }
  return {
    Platform: { OS: 'android' as const },
    Keyboard: {
      addListener: jest.fn(
        (eventName: string, callback: (e: { endCoordinates: { screenY: number } }) => void) => {
          const g = globalThis as Record<string, unknown>
          const state =
            (g[KEYBOARD_HANDLERS_KEY] as AndroidHandlers | undefined) ??
            ({ didShow: [], didHide: [] } satisfies AndroidHandlers)
          if (eventName === 'keyboardDidShow') {
            state.didShow.push(callback)
          } else if (eventName === 'keyboardDidHide') {
            state.didHide.push(callback)
          }
          g[KEYBOARD_HANDLERS_KEY] = state
          return { remove: jest.fn() }
        },
      ),
    },
    useWindowDimensions: jest.fn(() => windowDims),
    Dimensions: {
      get: jest.fn(() => ({ ...windowDims })),
    },
  }
})

jest.mock('uniswap/src/utils/useKeyboardLayout', () => {
  return jest.requireActual('uniswap/src/utils/useKeyboardLayout.native.ts')
})

function getHandlers(): AndroidHandlers {
  const g = globalThis as Record<string, unknown>
  return (g[KEYBOARD_HANDLERS_KEY] as AndroidHandlers | undefined) ?? { didShow: [], didHide: [] }
}

const showKeyboard = async (): Promise<void> => {
  await act(async () => {
    for (const handler of getHandlers().didShow) {
      handler({
        endCoordinates: {
          screenY: SHOWN_KEYBOARD_Y,
        },
      })
    }
  })
}

const hideKeyboard = async (): Promise<void> => {
  await act(async () => {
    for (const handler of getHandlers().didHide) {
      handler({
        endCoordinates: {
          screenY: HIDDEN_KEYBOARD_Y,
        },
      })
    }
  })
}

describe(useKeyboardLayout, () => {
  beforeEach(() => {
    const store = globalThis as Record<string, unknown>
    store[KEYBOARD_HANDLERS_KEY] = {
      didShow: [],
      didHide: [],
    } satisfies AndroidHandlers
  })

  it('returns isVisible as false if keyboard is not visible', () => {
    const { result } = renderHook(() => useKeyboardLayout())

    expect(result.current.isVisible).toBe(false)
  })

  it('returns isVisible value', async () => {
    const { result } = renderHook(() => useKeyboardLayout())

    await showKeyboard()

    expect(result.current.isVisible).toBe(true)

    await hideKeyboard()

    expect(result.current.isVisible).toBe(false)
  })

  it('returns correct containerHeight', async () => {
    const { result } = renderHook(() => useKeyboardLayout())

    await showKeyboard()

    expect(result.current.containerHeight).toBe(SHOWN_KEYBOARD_Y)

    await hideKeyboard()

    expect(result.current.containerHeight).toBe(HIDDEN_KEYBOARD_Y)
  })
})
